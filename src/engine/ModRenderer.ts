import * as THREE from 'three';
import { ModSkin } from '../types/vapor';
import { MOD_SKINS } from '../data/catalog';

/**
 * VAPORFLOW 3D — Procedural PBR 3D Hardware Mod Renderer
 * Zero external .glb/.hdr files: builds a machined industrial chassis,
 * dynamic OLED canvas screen, rotating airflow ring, glowing internal copper coil,
 * studio PMREM reflections, and 8 procedural luxury skins.
 */
export class ModRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private modGroup: THREE.Group;

  private bodyMesh!: THREE.Mesh;
  private trimMeshes: THREE.Mesh[] = [];
  private ledMaterials: THREE.MeshStandardMaterial[] = [];
  private coilMaterial!: THREE.MeshStandardMaterial;
  private innerCoilGroup!: THREE.Group;
  private airflowRing!: THREE.Mesh;
  private ledLight!: THREE.PointLight;

  // Dynamic OLED readout (throttled GPU uploads for locked 60fps mobile)
  private oledCanvas: HTMLCanvasElement;
  private oledCtx: CanvasRenderingContext2D;
  private oledTexture: THREE.CanvasTexture;
  private lastOledKey = '';
  private oledCooldown = 0;

  // Cached nozzle screen UV (recomputed only on resize, zero per-frame allocations)
  private nozzleScratch = new THREE.Vector3();
  private cachedNozzleUV = { x: 0.5, y: 0.34 };

  // Procedural skin materials cache
  private skinMaterials = new Map<string, THREE.Material>();
  private plasmaUniforms = {
    uTime: { value: 0 },
    uHeat: { value: 0 }
  };

  private currentSkin: ModSkin = MOD_SKINS[0];
  private targetTiltX = 0;
  private targetTiltY = 0;
  private currentTiltX = 0;
  private currentTiltY = 0;
  private targetAirflowAngle = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    this.camera.position.set(0, 0.9, 6.2);
    this.camera.lookAt(0, 0.72, 0);

    // Procedural studio lighting environment for crisp metallic reflections
    this.buildStudioEnvironment();

    this.oledCanvas = document.createElement('canvas');
    this.oledCanvas.width = 256;
    this.oledCanvas.height = 384;
    this.oledCtx = this.oledCanvas.getContext('2d')!;
    this.oledTexture = new THREE.CanvasTexture(this.oledCanvas);
    this.oledTexture.colorSpace = THREE.SRGBColorSpace;

    this.modGroup = new THREE.Group();
    // Anchor mod cleanly in lower-center of viewport above the control deck
    this.modGroup.position.set(0, -1.08, 0);
    this.scene.add(this.modGroup);

    this.buildMaterials();
    this.buildHardwareGeometry();
    this.setSkin(MOD_SKINS[0]);
    this.updateOled(85, 0.18, 215, 0, MOD_SKINS[0].oledHex);
    this.resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
  }

  private buildStudioEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x090b10);

    // Softbox studio light panels
    const panelMat1 = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const panelMat2 = new THREE.MeshBasicMaterial({ color: 0x8be9fd });
    const panelMat3 = new THREE.MeshBasicMaterial({ color: 0xffd194 });

    const topBox = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), panelMat1);
    topBox.position.set(0, 6, 2);
    topBox.rotation.x = Math.PI / 2;
    envScene.add(topBox);

    const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(3, 10), panelMat2);
    leftStrip.position.set(-6, 1, 3);
    leftStrip.rotation.y = Math.PI / 2.5;
    envScene.add(leftStrip);

    const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(3, 10), panelMat3);
    rightStrip.position.set(6, 1, 3);
    rightStrip.rotation.y = -Math.PI / 2.5;
    envScene.add(rightStrip);

    const envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = envRT.texture;
    pmrem.dispose();

    // Key & rim lights
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(3, 5, 5);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x94d2ff, 1.4);
    rimLight.position.set(-4, 2, -2);
    this.scene.add(rimLight);

    this.ledLight = new THREE.PointLight(0x00f0ff, 1.4, 5.5);
    this.ledLight.position.set(0, 0.6, 1.4);
    this.scene.add(this.ledLight);
  }

  private createCarbonTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0e1117';
    ctx.fillRect(0, 0, 256, 256);

    // Forged carbon weave cells
    const step = 16;
    for (let y = 0; y < 256; y += step) {
      for (let x = 0; x < 256; x += step) {
        const even = ((x + y) / step) % 2 === 0;
        const grad = ctx.createLinearGradient(x, y, x + step, y + step);
        if (even) {
          grad.addColorStop(0, '#202633');
          grad.addColorStop(0.5, '#11151d');
          grad.addColorStop(1, '#2a3140');
        } else {
          grad.addColorStop(0, '#131720');
          grad.addColorStop(0.5, '#252c3a');
          grad.addColorStop(1, '#0d1016');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, step - 1, step - 1);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 4);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createBrushedTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#adb6c4';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const shade = 155 + Math.floor(Math.random() * 48);
      ctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
      ctx.fillRect(0, y, 256, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createDamascusTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const u = x / 256;
        const v = y / 256;
        const wave =
          Math.sin(u * 26 + Math.sin(v * 14) * 2.4 + Math.cos((u + v) * 18) * 1.5) * 0.5 + 0.5;
        const bands = Math.sin(wave * 18.0) * 0.5 + 0.5;
        const lum = Math.floor(32 + bands * 115);
        const idx = (y * 256 + x) * 4;
        img.data[idx] = lum;
        img.data[idx + 1] = Math.min(255, lum + 5);
        img.data[idx + 2] = Math.min(255, lum + 14);
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 3);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildMaterials(): void {
    const carbonTex = this.createCarbonTexture();
    const brushedTex = this.createBrushedTexture();
    const damascusTex = this.createDamascusTexture();

    this.skinMaterials.set(
      'carbon',
      new THREE.MeshStandardMaterial({
        map: carbonTex,
        roughness: 0.42,
        metalness: 0.55
      })
    );

    this.skinMaterials.set(
      'titanium',
      new THREE.MeshStandardMaterial({
        map: brushedTex,
        color: 0xdbe4ef,
        roughness: 0.24,
        metalness: 0.94
      })
    );

    this.skinMaterials.set(
      'gold',
      new THREE.MeshStandardMaterial({
        color: 0xffcc4d,
        roughness: 0.12,
        metalness: 0.99
      })
    );

    this.skinMaterials.set(
      'prism',
      new THREE.MeshPhysicalMaterial({
        color: 0x3b1d75,
        metalness: 0.88,
        roughness: 0.16,
        iridescence: 1.0,
        iridescenceIOR: 1.65,
        iridescenceThicknessRange: [180, 620],
        clearcoat: 1.0,
        clearcoatRoughness: 0.08
      })
    );

    this.skinMaterials.set(
      'damascus',
      new THREE.MeshStandardMaterial({
        map: damascusTex,
        roughness: 0.28,
        metalness: 0.92
      })
    );

    // Frosted Quartz: reflective translucent glass without expensive Three.js transmission pass
    this.skinMaterials.set(
      'quartz',
      new THREE.MeshPhysicalMaterial({
        color: 0xdbe7f5,
        metalness: 0.12,
        roughness: 0.18,
        transparent: true,
        opacity: 0.52,
        clearcoat: 0.9,
        clearcoatRoughness: 0.1,
        envMapIntensity: 1.6,
        depthWrite: false
      })
    );

    this.skinMaterials.set(
      'emerald',
      new THREE.MeshPhysicalMaterial({
        color: 0x064432,
        metalness: 0.72,
        roughness: 0.2,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12
      })
    );

    // Solar Plasma animated volcanic fissure shader
    this.skinMaterials.set(
      'plasma',
      new THREE.ShaderMaterial({
        uniforms: this.plasmaUniforms,
        vertexShader: `
          varying vec3 vPos;
          varying vec3 vNormal;
          void main() {
            vPos = position;
            vNormal = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uTime;
          uniform float uHeat;
          varying vec3 vPos;
          varying vec3 vNormal;
          void main() {
            float n1 = sin(vPos.x * 9.0 + uTime * 1.6) * cos(vPos.y * 8.0 - uTime * 1.1);
            float n2 = sin((vPos.x * 5.0 - vPos.y * 6.5) + uTime * 2.2);
            float vein = smoothstep(0.68, 0.95, abs(n1 + n2) * 0.55);
            vec3 basalt = vec3(0.06, 0.065, 0.075);
            vec3 light = normalize(vec3(0.4, 0.7, 0.6));
            float diff = max(dot(vNormal, light), 0.15);
            vec3 lava = mix(vec3(1.0, 0.25, 0.02), vec3(1.0, 0.72, 0.15), vein) * (1.2 + uHeat * 1.9);
            vec3 col = basalt * diff + lava * vein;
            gl_FragColor = vec4(col, 1.0);
          }
        `
      })
    );
  }

  private buildHardwareGeometry(): void {
    // 1. Chamfered industrial mod chassis
    const w = 0.92;
    const h = 1.45;
    const r = 0.18;
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 + r, -h / 2);
    shape.lineTo(w / 2 - r, -h / 2);
    shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r);
    shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    shape.lineTo(-w / 2, -h / 2 + r);
    shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);

    const bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 4
    });
    bodyGeo.center();

    this.bodyMesh = new THREE.Mesh(bodyGeo, this.skinMaterials.get('carbon')!);
    this.bodyMesh.position.set(0, 0, 0);
    this.modGroup.add(this.bodyMesh);

    // 2. Internal glowing copper coil (visible through Frosted Quartz & glass tank!)
    this.innerCoilGroup = new THREE.Group();
    this.coilMaterial = new THREE.MeshStandardMaterial({
      color: 0xc87533,
      metalness: 0.9,
      roughness: 0.25,
      emissive: new THREE.Color(0xff4d00),
      emissiveIntensity: 0.25
    });

    for (let i = 0; i < 6; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.14, 0.024, 12, 24),
        this.coilMaterial
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.22 + i * 0.09;
      this.innerCoilGroup.add(ring);
    }
    this.modGroup.add(this.innerCoilGroup);

    // 3. Recessed OLED Screen Bezel & Dynamic Display
    const bezelMat = new THREE.MeshStandardMaterial({
      color: 0x07090d,
      metalness: 0.85,
      roughness: 0.2
    });
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.84, 0.05), bezelMat);
    bezel.position.set(0, 0.08, 0.265);
    this.modGroup.add(bezel);

    const oledMat = new THREE.MeshBasicMaterial({ map: this.oledTexture });
    const oledPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.74), oledMat);
    oledPlane.position.set(0, 0.08, 0.295);
    this.modGroup.add(oledPlane);

    // 4. Side Emissive LED Accent Strips
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: new THREE.Color(0x00f0ff),
      emissiveIntensity: 1.6,
      roughness: 0.2
    });
    this.ledMaterials.push(ledMat);

    const leftLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.96, 0.06), ledMat);
    leftLed.position.set(-0.495, 0.04, 0.08);
    this.modGroup.add(leftLed);

    const rightLed = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.96, 0.06), ledMat);
    rightLed.position.set(0.495, 0.04, 0.08);
    this.modGroup.add(rightLed);

    // 5. Top 510 Deck, Rotating Knurled Airflow Ring, Glass Tank & Drip Tip
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x9aa4b2,
      metalness: 0.95,
      roughness: 0.2
    });

    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.1, 32), trimMat);
    deck.position.set(0, 0.82, 0);
    this.modGroup.add(deck);
    this.trimMeshes.push(deck);

    // Knurled airflow ring
    this.airflowRing = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.325, 0.14, 24), trimMat);
    this.airflowRing.position.set(0, 0.94, 0);
    this.modGroup.add(this.airflowRing);
    this.trimMeshes.push(this.airflowRing);

    // Glass tank chamber (reflective transparent glass — zero extra transmission render pass!)
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xe6f2ff,
      metalness: 0.22,
      roughness: 0.08,
      transparent: true,
      opacity: 0.28,
      envMapIntensity: 1.8,
      depthWrite: false
    });
    const tankGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.36, 32), glassMat);
    tankGlass.position.set(0, 1.18, 0);
    this.modGroup.add(tankGlass);

    // Inner tank chimney / glowing coil core
    const tankCoil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.34, 20),
      this.coilMaterial
    );
    tankCoil.position.set(0, 1.18, 0);
    this.modGroup.add(tankCoil);

    // Top cap
    const topCap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.31, 0.11, 32), trimMat);
    topCap.position.set(0, 1.41, 0);
    this.modGroup.add(topCap);
    this.trimMeshes.push(topCap);

    // 810 Ergonomic Drip Tip / Nozzle
    const dripTipMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      metalness: 0.35,
      roughness: 0.38
    });
    const dripTip = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.28, 28), dripTipMat);
    dripTip.position.set(0, 1.59, 0);
    this.modGroup.add(dripTip);

    // Glowing LED ring around top cap
    const topLedRing = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.015, 10, 32), ledMat);
    topLedRing.rotation.x = Math.PI / 2;
    topLedRing.position.set(0, 1.465, 0);
    this.modGroup.add(topLedRing);
  }

  public setSkin(skin: ModSkin): void {
    this.currentSkin = skin;
    const bodyMat = this.skinMaterials.get(skin.materialType) ?? this.skinMaterials.get('carbon')!;
    this.bodyMesh.material = bodyMat;

    // Show internal chassis coil prominently on Frosted Quartz
    this.innerCoilGroup.visible = skin.materialType === 'quartz';

    const ledColor = new THREE.Color(skin.ledHex);
    for (const mat of this.ledMaterials) {
      mat.color.copy(ledColor);
      mat.emissive.copy(ledColor);
    }
    this.ledLight.color.copy(ledColor);

    // Trim tint (e.g. gold trim for Stealth Emerald & Dubai Gold)
    const trimColor =
      skin.materialType === 'emerald' || skin.materialType === 'gold'
        ? 0xe2b84a
        : skin.materialType === 'carbon' || skin.materialType === 'plasma'
          ? 0x2a313e
          : 0xbac4d4;
    for (const mesh of this.trimMeshes) {
      (mesh.material as THREE.MeshStandardMaterial).color.setHex(trimColor);
    }
    this.lastOledKey = '';
  }

  public updateOled(
    wattage: number,
    ohm: number,
    tempC: number,
    coilHeat: number,
    oledHex: string
  ): void {
    const heatBucket = Math.round(coilHeat * 12);
    const tempStep = Math.round(tempC / 5) * 5;
    const key = `${wattage}-${ohm}-${tempStep}-${heatBucket}-${oledHex}`;
    if (key === this.lastOledKey) return;
    this.lastOledKey = key;

    const ctx = this.oledCtx;
    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, 256, 384);

    // Subtle scanline frame
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 236, 364);

    // Header
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText('VAPORFLOW', 24, 46);

    // Big Wattage readout
    ctx.fillStyle = oledHex;
    ctx.font = '700 76px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(wattage)}`, 22, 146);
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText('W', 186, 144);

    // Divider
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(22, 170, 212, 2);

    // Specs
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 22px "JetBrains Mono", monospace';
    ctx.fillText(`COIL  ${ohm.toFixed(2)}Ω`, 24, 216);
    ctx.fillText(`TEMP  ${Math.round(tempC)}°C`, 24, 254);

    // Thermal gauge bar
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(24, 294, 208, 22);
    ctx.fillStyle = coilHeat > 0.7 ? '#ff5500' : oledHex;
    ctx.fillRect(24, 294, Math.max(8, 208 * coilHeat), 22);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = '500 15px "JetBrains Mono", monospace';
    ctx.fillText(coilHeat > 0.05 ? 'COIL ACTIVE' : 'STANDBY', 24, 344);

    this.oledTexture.needsUpdate = true;
  }

  public setTilt(nx: number, ny: number): void {
    this.targetTiltY = THREE.MathUtils.clamp(nx * 0.35, -0.35, 0.35);
    this.targetTiltX = THREE.MathUtils.clamp(ny * 0.18, -0.18, 0.18);
  }

  public setAirflowDegrees(deg: number): void {
    this.targetAirflowAngle = ((deg - 15) / 50) * Math.PI * 0.8;
  }

  public resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    // Scale camera distance slightly on narrow portrait screens so the mod sits cleanly
    const isPortrait = h > w;
    this.camera.position.z = isPortrait ? 6.6 : 5.4;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    // Recompute cached nozzle UV cleanly on resize
    this.modGroup.updateMatrixWorld(true);
    this.nozzleScratch.set(0, 1.72, 0);
    this.modGroup.localToWorld(this.nozzleScratch);
    this.nozzleScratch.project(this.camera);
    this.cachedNozzleUV.x = THREE.MathUtils.clamp(this.nozzleScratch.x * 0.5 + 0.5, 0.15, 0.85);
    this.cachedNozzleUV.y = THREE.MathUtils.clamp(this.nozzleScratch.y * 0.5 + 0.5, 0.12, 0.45);
  }

  /** Returns cached normalized UV (0..1, 0=bottom) of the 3D drip-tip nozzle on screen */
  public getNozzleScreenUV(): { x: number; y: number } {
    return this.cachedNozzleUV;
  }

  public render(time: number, dt: number, wattage: number, coilHeat: number, tempC: number): void {
    // Smooth tilt & subtle idle breathing
    this.currentTiltX += (this.targetTiltX - this.currentTiltX) * Math.min(1, dt * 6);
    this.currentTiltY += (this.targetTiltY - this.currentTiltY) * Math.min(1, dt * 6);
    this.modGroup.rotation.y = this.currentTiltY + Math.sin(time * 0.7) * 0.06;
    this.modGroup.rotation.x = this.currentTiltX;

    // Smooth airflow valve ring rotation
    this.airflowRing.rotation.y +=
      (this.targetAirflowAngle - this.airflowRing.rotation.y) * Math.min(1, dt * 10);

    // Coil glow & LED pulse intensity
    const ledIntensity = 1.1 + coilHeat * 2.8 + Math.sin(time * 4.5) * 0.18;
    for (const mat of this.ledMaterials) {
      mat.emissiveIntensity = ledIntensity;
    }
    this.ledLight.intensity = 1.0 + coilHeat * 3.2;
    this.coilMaterial.emissiveIntensity = 0.15 + coilHeat * 4.2;

    // Update Solar Plasma shader uniforms
    this.plasmaUniforms.uTime.value = time;
    this.plasmaUniforms.uHeat.value = coilHeat;

    // Throttle OLED Canvas2D texture uploads to ~8Hz so GPU never stalls during firing
    this.oledCooldown -= dt;
    if (this.oledCooldown <= 0) {
      this.oledCooldown = 0.12;
      this.updateOled(wattage, 0.18, tempC, coilHeat, this.currentSkin.oledHex);
    }

    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.oledTexture.dispose();
    this.renderer.dispose();
  }
}
