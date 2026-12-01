/**
 * VAPORFLOW 3D — WebGL2 Eulerian Navier-Stokes GPU Fluid Solver
 * Ping-pong framebuffer solver: advection, curl, vorticity confinement,
 * gyroscope-aware buoyancy, divergence, Jacobi pressure solver, gradient subtraction,
 * and volumetric rim-lit smoke shading.
 */

interface FBO {
  texture: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
  texelSizeX: number;
  texelSizeY: number;
  attach(id: number): number;
}

interface DoubleFBO {
  width: number;
  height: number;
  texelSizeX: number;
  texelSizeY: number;
  read: FBO;
  write: FBO;
  swap(): void;
}

interface GLProgram {
  program: WebGLProgram;
  uniforms: Record<string, WebGLUniformLocation | null>;
  bind(): void;
}

const BASE_VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 aPosition;
out vec2 vUv;
out vec2 vL;
out vec2 vR;
out vec2 vT;
out vec2 vB;
uniform vec2 texelSize;

void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const CLEAR_SHADER = `#version 300 es
precision mediump float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTexture;
uniform float value;

void main () {
  fragColor = value * texture(uTexture, vUv);
}
`;

const SPLAT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 color;
uniform vec2 point;
uniform float radius;

void main () {
  vec2 p = vUv - point.xy;
  p.x *= aspectRatio;
  vec3 splat = exp(-dot(p, p) / max(radius, 0.00001)) * color;
  vec3 base = texture(uTarget, vUv).xyz;
  fragColor = vec4(base + splat, 1.0);
}
`;

const RING_DYE_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec3 color;
uniform vec2 point;
uniform float ringRadius;
uniform float thickness;

void main () {
  vec2 p = vUv - point;
  p.x *= aspectRatio;
  // Slightly flattened oval for perspective toroidal smoke ring look
  vec2 q = vec2(p.x, p.y * 1.45);
  float dist = abs(length(q) - ringRadius);
  float ring = exp(-(dist * dist) / max(thickness, 0.00001));
  vec3 base = texture(uTarget, vUv).xyz;
  fragColor = vec4(base + ring * color, 1.0);
}
`;

const RING_VEL_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec2 point;
uniform float ringRadius;
uniform float thickness;
uniform float strength;

void main () {
  vec2 p = vUv - point;
  p.x *= aspectRatio;
  vec2 q = vec2(p.x, p.y * 1.45);
  float r = length(q) + 1e-5;
  float dist = abs(r - ringRadius);
  float mask = exp(-(dist * dist) / max(thickness * 2.4, 0.00002));
  // Upward propulsion + slight outward radial expansion + toroidal roll
  vec2 radial = normalize(p + vec2(1e-5));
  vec2 vel = vec2(radial.x * 0.28, 1.0 + radial.y * 0.14) * strength * mask;
  vec2 base = texture(uTarget, vUv).xy;
  fragColor = vec4(base + vel, 0.0, 1.0);
}
`;

const VORTEX_VEL_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTarget;
uniform float aspectRatio;
uniform vec2 point;
uniform float radius;
uniform float strength;
uniform float updraft;

void main () {
  vec2 p = vUv - point;
  p.x *= aspectRatio;
  float r2 = dot(p, p);
  float mask = exp(-r2 / max(radius, 0.0001));
  // Tangential swirl + slight inward pull + vertical updraft
  vec2 tangent = vec2(-p.y, p.x) / (sqrt(r2) + 0.035);
  vec2 inward = -p * 1.6;
  vec2 vel = (tangent * strength + inward * (strength * 0.18) + vec2(0.0, updraft)) * mask;
  vec2 base = texture(uTarget, vUv).xy;
  fragColor = vec4(base + vel, 0.0, 1.0);
}
`;

const CURL_SHADER = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
uniform sampler2D uVelocity;

void main () {
  float L = texture(uVelocity, vL).y;
  float R = texture(uVelocity, vR).y;
  float T = texture(uVelocity, vT).x;
  float B = texture(uVelocity, vB).x;
  float vorticity = R - L - T + B;
  fragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);
}
`;

const VORTICITY_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform float curl;
uniform float dt;

void main () {
  float L = texture(uCurl, vL).x;
  float R = texture(uCurl, vR).x;
  float T = texture(uCurl, vT).x;
  float B = texture(uCurl, vB).x;
  float C = texture(uCurl, vUv).x;

  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= curl * C;
  force.y *= -1.0;

  vec2 velocity = texture(uVelocity, vUv).xy;
  velocity += force * dt;
  velocity = clamp(velocity, vec2(-1000.0), vec2(1000.0));
  fragColor = vec4(velocity, 0.0, 1.0);
}
`;

const BUOYANCY_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform vec2 buoyancyDir;
uniform float strength;
uniform float dt;

void main () {
  vec2 vel = texture(uVelocity, vUv).xy;
  vec3 dye = texture(uDye, vUv).rgb;
  float density = max(dye.r, max(dye.g, dye.b));
  // Warm vapor rises smoothly along tilted buoyancy vector
  vel += buoyancyDir * (density * strength * dt);
  fragColor = vec4(vel, 0.0, 1.0);
}
`;

const DIVERGENCE_SHADER = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
uniform sampler2D uVelocity;

void main () {
  float L = texture(uVelocity, vL).x;
  float R = texture(uVelocity, vR).x;
  float T = texture(uVelocity, vT).y;
  float B = texture(uVelocity, vB).y;

  vec2 C = texture(uVelocity, vUv).xy;
  if (vL.x < 0.0) { L = -C.x; }
  if (vR.x > 1.0) { R = -C.x; }
  if (vT.y > 1.0) { T = -C.y; }
  if (vB.y < 0.0) { B = -C.y; }

  float div = 0.5 * (R - L + T - B);
  fragColor = vec4(div, 0.0, 0.0, 1.0);
}
`;

const PRESSURE_SHADER = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;

void main () {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  float divergence = texture(uDivergence, vUv).x;
  float pressure = (L + R + B + T - divergence) * 0.25;
  fragColor = vec4(pressure, 0.0, 0.0, 1.0);
}
`;

const GRADIENT_SUBTRACT_SHADER = `#version 300 es
precision mediump float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;

void main () {
  float L = texture(uPressure, vL).x;
  float R = texture(uPressure, vR).x;
  float T = texture(uPressure, vT).x;
  float B = texture(uPressure, vB).x;
  vec2 velocity = texture(uVelocity, vUv).xy;
  velocity.xy -= vec2(R - L, T - B);
  fragColor = vec4(velocity, 0.0, 1.0);
}
`;

const ADVECT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 texelSize;
uniform float dt;
uniform float dissipation;

void main () {
  vec2 coord = vUv - dt * texture(uVelocity, vUv).xy * texelSize;
  vec4 result = texture(uSource, coord);
  float decay = 1.0 + dissipation * dt;
  fragColor = result / decay;
}
`;

const DISPLAY_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
in vec2 vL;
in vec2 vR;
in vec2 vT;
in vec2 vB;
out vec4 fragColor;
uniform sampler2D uDye;
uniform vec3 uAmbientGlow;
uniform float uGlowIntensity;

void main () {
  vec3 c = texture(uDye, vUv).rgb;
  vec3 cL = texture(uDye, vL).rgb;
  vec3 cR = texture(uDye, vR).rgb;
  vec3 cT = texture(uDye, vT).rgb;
  vec3 cB = texture(uDye, vB).rgb;

  // Estimate volumetric surface normal from smoke density gradient
  float dL = length(cL);
  float dR = length(cR);
  float dT = length(cT);
  float dB = length(cB);
  vec3 normal = normalize(vec3((dL - dR) * 2.2, (dB - dT) * 2.2, 0.45));
  vec3 lightDir = normalize(vec3(0.32, 0.78, 0.54));
  float diffuse = clamp(dot(normal, lightDir) * 0.55 + 0.62, 0.35, 1.25);

  // Subtle studio dark backdrop with bottom LED radial bounce
  vec2 centered = vUv - vec2(0.5, 0.5);
  float vignette = 1.0 - dot(centered, centered) * 0.85;
  vec3 bg = vec3(0.025, 0.029, 0.039) * clamp(vignette, 0.35, 1.0);

  // Soft LED uplight from mod nozzle
  vec2 nozzleDelta = vUv - vec2(0.5, 0.14);
  float uplight = exp(-dot(nozzleDelta, nozzleDelta) * 5.2) * (0.14 + uGlowIntensity * 0.24);
  bg += uAmbientGlow * uplight;

  // Soft velvety tone-mapping for silky volumetric smoke
  vec3 smoke = c * diffuse;
  // Add subtle translucent core brightness
  float density = clamp(length(c), 0.0, 2.5);
  smoke += uAmbientGlow * (density * 0.08 * uGlowIntensity);
  // Filmic soft shoulder so bright plumes stay silky instead of clipping harshly
  smoke = smoke / (vec3(1.0) + smoke * 0.42);

  vec3 finalColor = bg + smoke;
  fragColor = vec4(finalColor, 1.0);
}
`;

export class FluidSolver {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private quadVao: WebGLVertexArrayObject;

  private simWidth = 128;
  private simHeight = 256;
  private dyeWidth = 256;
  private dyeHeight = 512;

  private velocity!: DoubleFBO;
  private dye!: DoubleFBO;
  private divergence!: FBO;
  private curlFbo!: FBO;
  private pressure!: DoubleFBO;

  private clearProg!: GLProgram;
  private splatProg!: GLProgram;
  private ringDyeProg!: GLProgram;
  private ringVelProg!: GLProgram;
  private vortexVelProg!: GLProgram;
  private curlProg!: GLProgram;
  private vorticityProg!: GLProgram;
  private buoyancyProg!: GLProgram;
  private divergenceProg!: GLProgram;
  private pressureProg!: GLProgram;
  private gradientSubtractProg!: GLProgram;
  private advectProg!: GLProgram;
  private displayProg!: GLProgram;

  private buoyancyDir: [number, number] = [0, 1];
  private ambientGlow: [number, number, number] = [0.0, 0.94, 1.0];
  private glowIntensity = 0.25;

  public readonly velocityDissipation = 0.22;
  public readonly dyeDissipation = 0.38;
  public readonly curlStrength = 26;
  public pressureIterations = 12;
  public readonly buoyancyStrength = 14.5;

  private halfFloatExt: boolean;
  private linearFiltering: boolean;
  private isMobileDevice: boolean;
  private qualityTier: 'high' | 'balanced' = 'high';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.isMobileDevice =
      typeof window !== 'undefined' &&
      (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        window.matchMedia?.('(pointer: coarse)').matches);
    this.qualityTier = this.isMobileDevice ? 'balanced' : 'high';
    this.pressureIterations = this.isMobileDevice ? 10 : 14;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      depth: false,
      stencil: false,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance'
    });

    if (!gl) {
      throw new Error('WebGL2 is required for VaporFlow 3D FluidSolver');
    }

    this.gl = gl;
    this.halfFloatExt = Boolean(gl.getExtension('EXT_color_buffer_float'));
    this.linearFiltering = Boolean(gl.getExtension('OES_texture_float_linear'));
    // In WebGL2, half-float linear filtering is core!
    gl.disable(gl.BLEND);

    this.quadVao = this.createFullscreenQuad();
    this.initPrograms();
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  }

  private createFullscreenQuad(): WebGLVertexArrayObject {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]),
      gl.STATIC_DRAW
    );

    const indexBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);

    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    gl.bindVertexArray(null);
    return vao;
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`FluidSolver shader compile error: ${info}`);
    }
    return shader;
  }

  private createProgram(fragSource: string): GLProgram {
    const gl = this.gl;
    const vert = this.compileShader(gl.VERTEX_SHADER, BASE_VERTEX_SHADER);
    const frag = this.compileShader(gl.FRAGMENT_SHADER, fragSource);
    const program = gl.createProgram()!;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(program);
      throw new Error(`FluidSolver program link error: ${info}`);
    }

    gl.deleteShader(vert);
    gl.deleteShader(frag);

    const uniforms: Record<string, WebGLUniformLocation | null> = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (info) {
        uniforms[info.name] = gl.getUniformLocation(program, info.name);
      }
    }

    return {
      program,
      uniforms,
      bind: () => gl.useProgram(program)
    };
  }

  private initPrograms(): void {
    this.clearProg = this.createProgram(CLEAR_SHADER);
    this.splatProg = this.createProgram(SPLAT_SHADER);
    this.ringDyeProg = this.createProgram(RING_DYE_SHADER);
    this.ringVelProg = this.createProgram(RING_VEL_SHADER);
    this.vortexVelProg = this.createProgram(VORTEX_VEL_SHADER);
    this.curlProg = this.createProgram(CURL_SHADER);
    this.vorticityProg = this.createProgram(VORTICITY_SHADER);
    this.buoyancyProg = this.createProgram(BUOYANCY_SHADER);
    this.divergenceProg = this.createProgram(DIVERGENCE_SHADER);
    this.pressureProg = this.createProgram(PRESSURE_SHADER);
    this.gradientSubtractProg = this.createProgram(GRADIENT_SUBTRACT_SHADER);
    this.advectProg = this.createProgram(ADVECT_SHADER);
    this.displayProg = this.createProgram(DISPLAY_SHADER);
  }

  private getTextureFormat(channels: 'rgba' | 'rg' | 'r'): {
    internalFormat: number;
    format: number;
    type: number;
    filter: number;
  } {
    const gl = this.gl;
    if (this.halfFloatExt) {
      const filter = gl.LINEAR;
      if (channels === 'r') {
        return { internalFormat: gl.R16F, format: gl.RED, type: gl.HALF_FLOAT, filter };
      }
      if (channels === 'rg') {
        return { internalFormat: gl.RG16F, format: gl.RG, type: gl.HALF_FLOAT, filter };
      }
      return { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter };
    }
    // Safe fallback if EXT_color_buffer_float is absent
    return {
      internalFormat: gl.RGBA8,
      format: gl.RGBA,
      type: gl.UNSIGNED_BYTE,
      filter: this.linearFiltering ? gl.LINEAR : gl.LINEAR
    };
  }

  private createFBO(w: number, h: number, channels: 'rgba' | 'rg' | 'r'): FBO {
    const gl = this.gl;
    const fmt = this.getTextureFormat(channels);

    gl.activeTexture(gl.TEXTURE0);
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fmt.filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, fmt.format, fmt.type, null);

    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    return {
      texture,
      fbo,
      width: w,
      height: h,
      texelSizeX: 1.0 / w,
      texelSizeY: 1.0 / h,
      attach(id: number): number {
        gl.activeTexture(gl.TEXTURE0 + id);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        return id;
      }
    };
  }

  private createDoubleFBO(w: number, h: number, channels: 'rgba' | 'rg' | 'r'): DoubleFBO {
    let fbo1 = this.createFBO(w, h, channels);
    let fbo2 = this.createFBO(w, h, channels);

    return {
      width: w,
      height: h,
      texelSizeX: fbo1.texelSizeX,
      texelSizeY: fbo1.texelSizeY,
      get read() {
        return fbo1;
      },
      set read(v: FBO) {
        fbo1 = v;
      },
      get write() {
        return fbo2;
      },
      set write(v: FBO) {
        fbo2 = v;
      },
      swap() {
        const tmp = fbo1;
        fbo1 = fbo2;
        fbo2 = tmp;
      }
    };
  }

  private destroyFBO(fbo?: FBO): void {
    if (!fbo) return;
    this.gl.deleteTexture(fbo.texture);
    this.gl.deleteFramebuffer(fbo.fbo);
  }

  private destroyDoubleFBO(dfbo?: DoubleFBO): void {
    if (!dfbo) return;
    this.destroyFBO(dfbo.read);
    this.destroyFBO(dfbo.write);
  }

  private initFramebuffers(): void {
    this.destroyDoubleFBO(this.velocity);
    this.destroyDoubleFBO(this.dye);
    this.destroyFBO(this.divergence);
    this.destroyFBO(this.curlFbo);
    this.destroyDoubleFBO(this.pressure);

    this.velocity = this.createDoubleFBO(this.simWidth, this.simHeight, 'rg');
    this.dye = this.createDoubleFBO(this.dyeWidth, this.dyeHeight, 'rgba');
    this.divergence = this.createFBO(this.simWidth, this.simHeight, 'r');
    this.curlFbo = this.createFBO(this.simWidth, this.simHeight, 'r');
    this.pressure = this.createDoubleFBO(this.simWidth, this.simHeight, 'r');
  }

  public resize(clientWidth: number, clientHeight: number): void {
    // Smoke is naturally soft/volumetric: capping display DPR at 1.25 on mobile
    // cuts fragment fill-rate by ~60% on 1080p+ phones with zero visual loss.
    const maxDpr = this.isMobileDevice ? 1.25 : 1.5;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    const width = Math.max(1, Math.floor(clientWidth * dpr));
    const height = Math.max(1, Math.floor(clientHeight * dpr));

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }

    // Auto-scale fluid grid to guarantee locked 60fps on mid-range Android GPUs
    const isLandscape = clientWidth > clientHeight;
    const baseDyeShort = this.qualityTier === 'balanced' ? 192 : 256;
    const baseDyeLong = this.qualityTier === 'balanced' ? 384 : 512;
    const baseSimShort = this.qualityTier === 'balanced' ? 96 : 128;
    const baseSimLong = this.qualityTier === 'balanced' ? 192 : 256;

    const nextDyeW = isLandscape ? baseDyeLong : baseDyeShort;
    const nextDyeH = isLandscape ? baseDyeShort : baseDyeLong;
    const nextSimW = isLandscape ? baseSimLong : baseSimShort;
    const nextSimH = isLandscape ? baseSimShort : baseSimLong;

    if (
      !this.dye ||
      this.dyeWidth !== nextDyeW ||
      this.dyeHeight !== nextDyeH
    ) {
      this.dyeWidth = nextDyeW;
      this.dyeHeight = nextDyeH;
      this.simWidth = nextSimW;
      this.simHeight = nextSimH;
      this.initFramebuffers();
    }
  }

  /** Step down GPU pressure iterations if dynamic FPS monitor detects heavy load */
  public setPerformanceMode(lowLoad: boolean): void {
    this.pressureIterations = lowLoad ? 8 : this.isMobileDevice ? 10 : 14;
  }

  private blit(target: FBO | null): void {
    const gl = this.gl;
    if (target === null) {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    } else {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    }
    gl.bindVertexArray(this.quadVao);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  public setBuoyancyDirection(gx: number, gy: number): void {
    const len = Math.hypot(gx, gy) || 1;
    this.buoyancyDir[0] = gx / len;
    this.buoyancyDir[1] = gy / len;
  }

  public setAmbientGlow(rgb: [number, number, number], intensity: number): void {
    this.ambientGlow = rgb;
    this.glowIntensity = intensity;
  }

  public getAspectRatio(): number {
    return this.canvas.width / Math.max(1, this.canvas.height);
  }

  /** Inject velocity + dye splat at normalized UV (0..1, 0=bottom, 1=top) */
  public splat(
    x: number,
    y: number,
    dx: number,
    dy: number,
    color: [number, number, number],
    radius = 0.0045
  ): void {
    const gl = this.gl;
    const aspect = this.getAspectRatio();

    // Velocity splat
    this.splatProg.bind();
    gl.uniform1i(this.splatProg.uniforms.uTarget, this.velocity.read.attach(0));
    gl.uniform1f(this.splatProg.uniforms.aspectRatio, aspect);
    gl.uniform2f(this.splatProg.uniforms.point, x, y);
    gl.uniform3f(this.splatProg.uniforms.color, dx, dy, 0.0);
    gl.uniform1f(this.splatProg.uniforms.radius, radius);
    this.blit(this.velocity.write);
    this.velocity.swap();

    // Dye splat
    gl.uniform1i(this.splatProg.uniforms.uTarget, this.dye.read.attach(0));
    gl.uniform3f(this.splatProg.uniforms.color, color[0], color[1], color[2]);
    gl.uniform1f(this.splatProg.uniforms.radius, radius * 1.15);
    this.blit(this.dye.write);
    this.dye.swap();
  }

  /** Inject pure velocity (for touch slicing and mic blow wind jet) */
  public splatVelocity(
    x: number,
    y: number,
    dx: number,
    dy: number,
    radius = 0.006
  ): void {
    const gl = this.gl;
    this.splatProg.bind();
    gl.uniform1i(this.splatProg.uniforms.uTarget, this.velocity.read.attach(0));
    gl.uniform1f(this.splatProg.uniforms.aspectRatio, this.getAspectRatio());
    gl.uniform2f(this.splatProg.uniforms.point, x, y);
    gl.uniform3f(this.splatProg.uniforms.color, dx, dy, 0.0);
    gl.uniform1f(this.splatProg.uniforms.radius, radius);
    this.blit(this.velocity.write);
    this.velocity.swap();
  }

  /** Inject a toroidal O-Ring (both smoke ring dye and upward curling velocity) */
  public splatRing(
    x: number,
    y: number,
    ringRadius: number,
    thickness: number,
    color: [number, number, number],
    strength: number
  ): void {
    const gl = this.gl;
    const aspect = this.getAspectRatio();

    // Ring velocity
    this.ringVelProg.bind();
    gl.uniform1i(this.ringVelProg.uniforms.uTarget, this.velocity.read.attach(0));
    gl.uniform1f(this.ringVelProg.uniforms.aspectRatio, aspect);
    gl.uniform2f(this.ringVelProg.uniforms.point, x, y);
    gl.uniform1f(this.ringVelProg.uniforms.ringRadius, ringRadius);
    gl.uniform1f(this.ringVelProg.uniforms.thickness, thickness);
    gl.uniform1f(this.ringVelProg.uniforms.strength, strength);
    this.blit(this.velocity.write);
    this.velocity.swap();

    // Ring dye
    this.ringDyeProg.bind();
    gl.uniform1i(this.ringDyeProg.uniforms.uTarget, this.dye.read.attach(0));
    gl.uniform1f(this.ringDyeProg.uniforms.aspectRatio, aspect);
    gl.uniform2f(this.ringDyeProg.uniforms.point, x, y);
    gl.uniform3f(this.ringDyeProg.uniforms.color, color[0], color[1], color[2]);
    gl.uniform1f(this.ringDyeProg.uniforms.ringRadius, ringRadius);
    gl.uniform1f(this.ringDyeProg.uniforms.thickness, thickness);
    this.blit(this.dye.write);
    this.dye.swap();
  }

  /** Inject localized swirling tornado vortex velocity */
  public splatVortex(
    x: number,
    y: number,
    radius: number,
    strength: number,
    updraft: number
  ): void {
    const gl = this.gl;
    this.vortexVelProg.bind();
    gl.uniform1i(this.vortexVelProg.uniforms.uTarget, this.velocity.read.attach(0));
    gl.uniform1f(this.vortexVelProg.uniforms.aspectRatio, this.getAspectRatio());
    gl.uniform2f(this.vortexVelProg.uniforms.point, x, y);
    gl.uniform1f(this.vortexVelProg.uniforms.radius, radius);
    gl.uniform1f(this.vortexVelProg.uniforms.strength, strength);
    gl.uniform1f(this.vortexVelProg.uniforms.updraft, updraft);
    this.blit(this.velocity.write);
    this.velocity.swap();
  }

  /** Clear all smoke & velocity cleanly */
  public clear(): void {
    const gl = this.gl;
    this.clearProg.bind();
    gl.uniform1f(this.clearProg.uniforms.value, 0.0);

    gl.uniform1i(this.clearProg.uniforms.uTexture, this.dye.read.attach(0));
    this.blit(this.dye.write);
    this.dye.swap();

    gl.uniform1i(this.clearProg.uniforms.uTexture, this.velocity.read.attach(0));
    this.blit(this.velocity.write);
    this.velocity.swap();

    gl.uniform1i(this.clearProg.uniforms.uTexture, this.pressure.read.attach(0));
    this.blit(this.pressure.write);
    this.pressure.swap();
  }

  /** Advance fluid simulation by dt seconds and render to canvas */
  public step(dt: number): void {
    const gl = this.gl;
    const clampedDt = Math.min(dt, 0.0166);

    // 1. Curl
    this.curlProg.bind();
    gl.uniform2f(
      this.curlProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.curlProg.uniforms.uVelocity, this.velocity.read.attach(0));
    this.blit(this.curlFbo);

    // 2. Vorticity confinement
    this.vorticityProg.bind();
    gl.uniform2f(
      this.vorticityProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.vorticityProg.uniforms.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(this.vorticityProg.uniforms.uCurl, this.curlFbo.attach(1));
    gl.uniform1f(this.vorticityProg.uniforms.curl, this.curlStrength);
    gl.uniform1f(this.vorticityProg.uniforms.dt, clampedDt);
    this.blit(this.velocity.write);
    this.velocity.swap();

    // 3. Buoyancy (tilts with device gyroscope)
    this.buoyancyProg.bind();
    gl.uniform1i(this.buoyancyProg.uniforms.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(this.buoyancyProg.uniforms.uDye, this.dye.read.attach(1));
    gl.uniform2f(
      this.buoyancyProg.uniforms.buoyancyDir,
      this.buoyancyDir[0],
      this.buoyancyDir[1]
    );
    gl.uniform1f(this.buoyancyProg.uniforms.strength, this.buoyancyStrength);
    gl.uniform1f(this.buoyancyProg.uniforms.dt, clampedDt);
    this.blit(this.velocity.write);
    this.velocity.swap();

    // 4. Divergence
    this.divergenceProg.bind();
    gl.uniform2f(
      this.divergenceProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.divergenceProg.uniforms.uVelocity, this.velocity.read.attach(0));
    this.blit(this.divergence);

    // 5. Dampen pressure before Jacobi iterations
    this.clearProg.bind();
    gl.uniform1i(this.clearProg.uniforms.uTexture, this.pressure.read.attach(0));
    gl.uniform1f(this.clearProg.uniforms.value, 0.8);
    this.blit(this.pressure.write);
    this.pressure.swap();

    // 6. Jacobi Pressure Solver
    this.pressureProg.bind();
    gl.uniform2f(
      this.pressureProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.pressureProg.uniforms.uDivergence, this.divergence.attach(0));
    for (let i = 0; i < this.pressureIterations; i++) {
      gl.uniform1i(this.pressureProg.uniforms.uPressure, this.pressure.read.attach(1));
      this.blit(this.pressure.write);
      this.pressure.swap();
    }

    // 7. Gradient Subtract (project velocity to divergence-free field)
    this.gradientSubtractProg.bind();
    gl.uniform2f(
      this.gradientSubtractProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.gradientSubtractProg.uniforms.uPressure, this.pressure.read.attach(0));
    gl.uniform1i(this.gradientSubtractProg.uniforms.uVelocity, this.velocity.read.attach(1));
    this.blit(this.velocity.write);
    this.velocity.swap();

    // 8. Advect Velocity
    this.advectProg.bind();
    gl.uniform2f(
      this.advectProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.advectProg.uniforms.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(this.advectProg.uniforms.uSource, this.velocity.read.attach(0));
    gl.uniform1f(this.advectProg.uniforms.dt, clampedDt);
    gl.uniform1f(this.advectProg.uniforms.dissipation, this.velocityDissipation);
    this.blit(this.velocity.write);
    this.velocity.swap();

    // 9. Advect Dye
    gl.uniform2f(
      this.advectProg.uniforms.texelSize,
      this.velocity.texelSizeX,
      this.velocity.texelSizeY
    );
    gl.uniform1i(this.advectProg.uniforms.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(this.advectProg.uniforms.uSource, this.dye.read.attach(1));
    gl.uniform1f(this.advectProg.uniforms.dissipation, this.dyeDissipation);
    this.blit(this.dye.write);
    this.dye.swap();

    // 10. Display to screen with volumetric lighting
    this.displayProg.bind();
    gl.uniform2f(
      this.displayProg.uniforms.texelSize,
      this.dye.texelSizeX,
      this.dye.texelSizeY
    );
    gl.uniform1i(this.displayProg.uniforms.uDye, this.dye.read.attach(0));
    gl.uniform3f(
      this.displayProg.uniforms.uAmbientGlow,
      this.ambientGlow[0],
      this.ambientGlow[1],
      this.ambientGlow[2]
    );
    gl.uniform1f(this.displayProg.uniforms.uGlowIntensity, this.glowIntensity);
    this.blit(null);
  }

  public dispose(): void {
    this.destroyDoubleFBO(this.velocity);
    this.destroyDoubleFBO(this.dye);
    this.destroyFBO(this.divergence);
    this.destroyFBO(this.curlFbo);
    this.destroyDoubleFBO(this.pressure);
    this.gl.deleteVertexArray(this.quadVao);
  }
}
