import { FluidSolver } from './FluidSolver';
import { ModRenderer } from './ModRenderer';
import { TrickController } from './TrickController';
import { VaporAudio } from './VaporAudio';
import { getSkinById, getVaporColorById } from '../data/catalog';
import { ModSkin, SkinId, TrickId, VaporColor, VaporColorId } from '../types/vapor';

export interface VaporEngineCallbacks {
  onSparksEarned?: (amount: number) => void;
}

interface PointerTrack {
  id: number;
  x: number;
  y: number;
  lastX: number;
  lastY: number;
}

function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * VAPORFLOW 3D — Standalone 60fps Engine
 * Runs strictly inside requestAnimationFrame with ZERO React state updates per frame.
 * Updates thermal SVG ring and live coil readouts via optional direct DOM element refs.
 */
export class VaporEngine {
  private fluidCanvas: HTMLCanvasElement;
  private modCanvas: HTMLCanvasElement;
  private solver: FluidSolver;
  private modRenderer: ModRenderer;
  private tricks: TrickController;
  private audio: VaporAudio;
  private callbacks: VaporEngineCallbacks;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;

  // Hardware physics state (mutable, zero React re-renders)
  private isFiring = false;
  private wattage = 85; // 15..200 W
  private airflowDeg = 42; // 15..65 deg
  private coilHeat = 0; // 0..1
  private currentSkin: ModSkin = getSkinById('obsidian-carbon');
  private currentColor: VaporColor = getVaporColorById('electric-cyan');

  // Sparks accumulation (batched so React only updates every ~0.5s when earning sparks)
  private sparkBuffer = 0;
  private sparkFlushTimer = 0;

  // Direct DOM refs for 60fps zero-React-rerender HUD thermal ring & temp text
  private thermalRingEl: SVGCircleElement | null = null;
  private thermalCircumference = 251.327;
  private tempReadoutEl: HTMLElement | null = null;

  // Touch slicing pointers
  private activePointers = new Map<number, PointerTrack>();

  // Bound event listeners for clean teardown
  private handleResizeBound: () => void;
  private handleOrientationBound: (e: DeviceOrientationEvent) => void;

  constructor(
    fluidCanvas: HTMLCanvasElement,
    modCanvas: HTMLCanvasElement,
    callbacks: VaporEngineCallbacks = {}
  ) {
    this.fluidCanvas = fluidCanvas;
    this.modCanvas = modCanvas;
    this.callbacks = callbacks;

    this.solver = new FluidSolver(fluidCanvas);
    this.modRenderer = new ModRenderer(modCanvas);
    this.tricks = new TrickController();
    this.audio = new VaporAudio();

    this.solver.setAmbientGlow(hexToRgbNorm(this.currentSkin.ledHex), 0.28);
    this.modRenderer.setAirflowDegrees(this.airflowDeg);

    this.handleResizeBound = this.handleResize.bind(this);
    this.handleOrientationBound = this.handleDeviceOrientation.bind(this);

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('deviceorientation', this.handleOrientationBound);
    this.bindTouchSlicing();

    // Launch a soft welcoming vapor wisp so the stage feels alive immediately
    this.emitWelcomePlume();
    this.start();
  }

  private emitWelcomePlume(): void {
    const nozzle = this.modRenderer.getNozzleScreenUV();
    const rgb = this.tricks.resolveColor(this.currentColor, 0, 0.72);
    this.solver.splat(nozzle.x, nozzle.y + 0.02, 18, 260, rgb, 0.0045);
    this.solver.splat(nozzle.x - 0.015, nozzle.y + 0.04, -24, 210, rgb, 0.0038);
  }

  private bindTouchSlicing(): void {
    const el = this.fluidCanvas;

    const toUV = (clientX: number, clientY: number) => {
      const rect = el.getBoundingClientRect();
      return {
        x: (clientX - rect.left) / Math.max(1, rect.width),
        y: 1.0 - (clientY - rect.top) / Math.max(1, rect.height)
      };
    };

    el.addEventListener('pointerdown', (e) => {
      const uv = toUV(e.clientX, e.clientY);
      this.activePointers.set(e.pointerId, {
        id: e.pointerId,
        x: uv.x,
        y: uv.y,
        lastX: uv.x,
        lastY: uv.y
      });
      this.modRenderer.setTilt((uv.x - 0.5) * 2, (uv.y - 0.5) * 2);
    });

    el.addEventListener('pointermove', (e) => {
      const track = this.activePointers.get(e.pointerId);
      const uv = toUV(e.clientX, e.clientY);

      // Subtle 3D hardware parallax even on hover
      this.modRenderer.setTilt((uv.x - 0.5) * 1.4, (uv.y - 0.5) * 1.2);

      if (!track) return;
      const dx = (uv.x - track.lastX) * 6200;
      const dy = (uv.y - track.lastY) * 6200;
      track.lastX = track.x;
      track.lastY = track.y;
      track.x = uv.x;
      track.y = uv.y;

      if (Math.abs(dx) + Math.abs(dy) > 1.5) {
        this.solver.splatVelocity(uv.x, uv.y, dx, dy, 0.0052);
      }
    });

    const endPointer = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);
    };
    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);
    el.addEventListener('pointerleave', endPointer);
  }

  private handleDeviceOrientation(e: DeviceOrientationEvent): void {
    if (e.gamma === null || e.beta === null) return;
    // gamma: left-right tilt (-90..90), beta: front-back tilt (-180..180)
    const tiltRad = (Math.max(-65, Math.min(65, e.gamma)) * Math.PI) / 180;
    // Smoke rises opposite to gravity (always toward ceiling)
    const gx = -Math.sin(tiltRad);
    const gy = Math.cos(tiltRad);
    this.solver.setBuoyancyDirection(gx, gy);
    this.modRenderer.setTilt(e.gamma / 45, (e.beta - 45) / 60);
  }

  private handleResize(): void {
    const w = this.fluidCanvas.clientWidth || window.innerWidth;
    const h = this.fluidCanvas.clientHeight || window.innerHeight;
    this.solver.resize(w, h);
    this.modRenderer.resize(w, h);
  }

  /** Attach direct DOM refs so thermal ring animates at 60fps with ZERO React renders */
  public attachHudRefs(
    thermalRingEl: SVGCircleElement | null,
    circumference: number,
    tempReadoutEl: HTMLElement | null
  ): void {
    this.thermalRingEl = thermalRingEl;
    this.thermalCircumference = circumference;
    this.tempReadoutEl = tempReadoutEl;
  }

  public setFiring(firing: boolean): void {
    if (firing === this.isFiring) return;
    this.isFiring = firing;
    if (firing) {
      this.audio.startFire();
      const nozzle = this.modRenderer.getNozzleScreenUV();
      const res = this.tricks.onFirePress(this.solver, {
        time: this.elapsed,
        dt: 0.016,
        wattage: this.wattage,
        coilHeat: Math.max(0.25, this.coilHeat),
        airflowDeg: this.airflowDeg,
        color: this.currentColor,
        nozzleX: nozzle.x,
        nozzleY: nozzle.y
      });
      if (res.firedRing) {
        this.audio.playORingPop();
        this.sparkBuffer += this.tricks.getTrick() === 'double-halo' ? 18 : 12;
      }
    } else {
      this.audio.stopFire(this.coilHeat);
    }
  }

  public setWattage(w: number): void {
    const clamped = Math.max(15, Math.min(200, Math.round(w)));
    if (clamped !== this.wattage) {
      this.wattage = clamped;
      this.audio.playDialClick();
    }
  }

  public setAirflow(deg: number): void {
    this.airflowDeg = Math.max(15, Math.min(65, Math.round(deg)));
    this.modRenderer.setAirflowDegrees(this.airflowDeg);
  }

  public setTrick(trick: TrickId): void {
    this.tricks.setTrick(trick);
    this.audio.playDialClick();
  }

  public setSkin(skinId: SkinId): void {
    this.currentSkin = getSkinById(skinId);
    this.modRenderer.setSkin(this.currentSkin);
    this.solver.setAmbientGlow(hexToRgbNorm(this.currentSkin.ledHex), 0.28 + this.coilHeat * 0.7);
    this.audio.playDialClick();
  }

  public setVaporColor(colorId: VaporColorId): void {
    this.currentColor = getVaporColorById(colorId);
    this.audio.playDialClick();
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public async toggleMicBlow(enable: boolean): Promise<boolean> {
    return this.audio.toggleMicBlow(enable);
  }

  public clearSmoke(): void {
    this.solver.clear();
    this.audio.playDialClick();
  }

  private start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.033, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.elapsed += dt;

      this.tick(dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  private tick(dt: number): void {
    // 1. Thermal coil ramp (heats faster at higher wattage, cools smoothly on release)
    const heatRate = 0.65 + (this.wattage / 200) * 1.15;
    if (this.isFiring) {
      this.coilHeat = Math.min(1, this.coilHeat + dt * heatRate);
      // Earn passive cloud sparks while firing
      this.sparkBuffer += dt * (4 + (this.wattage / 200) * 8);
    } else {
      this.coilHeat = Math.max(0, this.coilHeat - dt * 0.92);
    }

    const tempC = 28 + this.coilHeat * (145 + (this.wattage / 200) * 115);

    // 2. Emit fluid smoke via TrickController
    const nozzle = this.modRenderer.getNozzleScreenUV();
    const { firedRing } = this.tricks.update(this.solver, this.isFiring, {
      time: this.elapsed,
      dt,
      wattage: this.wattage,
      coilHeat: this.coilHeat,
      airflowDeg: this.airflowDeg,
      color: this.currentColor,
      nozzleX: nozzle.x,
      nozzleY: nozzle.y
    });

    if (firedRing) {
      this.audio.playORingPop();
      this.sparkBuffer += 12;
    }

    // 3. Microphone "Blow-to-Disperse" radial wind jet
    const micLevel = this.audio.sampleMicBlowLevel();
    if (micLevel > 0.05) {
      const windForce = micLevel * 1150;
      const angle = (Math.random() - 0.5) * Math.PI * 2;
      this.solver.splatVelocity(
        0.5 + (Math.random() - 0.5) * 0.16,
        0.55 + (Math.random() - 0.5) * 0.16,
        Math.cos(angle) * windForce,
        Math.sin(angle) * windForce + windForce * 0.35,
        0.028
      );
    }

    // 4. Update procedural ASMR audio & haptics
    this.audio.update(dt, this.wattage, this.coilHeat, this.airflowDeg);

    // 5. Update fluid ambient glow & step Navier-Stokes GPU solver
    this.solver.setAmbientGlow(hexToRgbNorm(this.currentSkin.ledHex), 0.22 + this.coilHeat * 0.85);
    this.solver.step(dt);

    // 6. Render 3D Hardware Mod overlay
    this.modRenderer.render(this.elapsed, dt, this.wattage, this.coilHeat, tempC);

    // 7. Direct DOM updates for 60fps SVG thermal ring (zero React re-renders!)
    if (this.thermalRingEl) {
      const offset = this.thermalCircumference * (1 - this.coilHeat);
      this.thermalRingEl.style.strokeDashoffset = `${offset.toFixed(1)}`;
    }
    if (this.tempReadoutEl) {
      this.tempReadoutEl.textContent = `${Math.round(tempC)}°C`;
    }

    // 8. Batched spark notifications (at most ~2x/sec only when sparks were earned)
    this.sparkFlushTimer += dt;
    if (this.sparkFlushTimer >= 0.45 && this.sparkBuffer >= 1) {
      const whole = Math.floor(this.sparkBuffer);
      this.sparkBuffer -= whole;
      this.sparkFlushTimer = 0;
      this.callbacks.onSparksEarned?.(whole);
    }
  }

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('deviceorientation', this.handleOrientationBound);
    this.audio.dispose();
    this.solver.dispose();
    this.modRenderer.dispose();
  }
}
