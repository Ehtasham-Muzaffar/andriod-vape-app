import { FluidSolver } from './FluidSolver';
import { TrickId, VaporColor } from '../types/vapor';

export interface TrickEmitContext {
  time: number;
  dt: number;
  wattage: number; // 15..200
  coilHeat: number; // 0..1
  airflowDeg: number; // 15..65
  color: VaporColor;
  nozzleX: number; // 0..1
  nozzleY: number; // 0..1
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 1) + 1) % 1;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [hue2rgb(hue + 1 / 3), hue2rgb(hue), hue2rgb(hue - 1 / 3)];
}

export class TrickController {
  private activeTrick: TrickId = 'cloud';
  private ringCooldown = 0;
  private pendingSecondHaloTimer = -1;
  private pendingHaloContext: {
    x: number;
    y: number;
    color: [number, number, number];
    power: number;
  } | null = null;

  public setTrick(trick: TrickId): void {
    this.activeTrick = trick;
    this.ringCooldown = 0;
  }

  public getTrick(): TrickId {
    return this.activeTrick;
  }

  public resolveColor(color: VaporColor, time: number, intensity = 1): [number, number, number] {
    if (color.chromatic) {
      const [r, g, b] = hslToRgb(time * 0.22, 0.92, 0.58);
      return [r * intensity, g * intensity, b * intensity];
    }
    return [color.rgb[0] * intensity, color.rgb[1] * intensity, color.rgb[2] * intensity];
  }

  /**
   * Called immediately when the user presses the fire button.
   * Returns true if a discrete O-Ring pop was fired (triggers O-Ring audio & sparks).
   */
  public onFirePress(solver: FluidSolver, ctx: TrickEmitContext): { firedRing: boolean } {
    const power = 0.45 + (ctx.wattage / 200) * 0.85;
    const rgb = this.resolveColor(ctx.color, ctx.time, 0.9 + power * 0.45);

    if (this.activeTrick === 'oring') {
      solver.splatRing(
        ctx.nozzleX,
        ctx.nozzleY + 0.04,
        0.048 + (ctx.airflowDeg / 65) * 0.02,
        0.00022,
        rgb,
        240 * power
      );
      this.ringCooldown = 0.36;
      return { firedRing: true };
    }

    if (this.activeTrick === 'double-halo') {
      // Primary outer halo
      solver.splatRing(
        ctx.nozzleX,
        ctx.nozzleY + 0.045,
        0.062,
        0.0002,
        rgb,
        255 * power
      );
      // Queue faster inner halo 140ms later
      this.pendingSecondHaloTimer = 0.14;
      this.pendingHaloContext = {
        x: ctx.nozzleX,
        y: ctx.nozzleY + 0.032,
        color: this.resolveColor(ctx.color, ctx.time + 0.35, 1.05 + power * 0.45),
        power
      };
      this.ringCooldown = 0.52;
      return { firedRing: true };
    }

    return { firedRing: false };
  }

  /**
   * Called every frame inside VaporEngine's RAF loop.
   * Returns { firedRing } if an auto-pulsed ring was launched while holding fire.
   */
  public update(
    solver: FluidSolver,
    isFiring: boolean,
    ctx: TrickEmitContext
  ): { firedRing: boolean } {
    let firedRing = false;

    // Handle queued second ring for Double Halo
    if (this.pendingSecondHaloTimer > 0) {
      this.pendingSecondHaloTimer -= ctx.dt;
      if (this.pendingSecondHaloTimer <= 0 && this.pendingHaloContext) {
        const h = this.pendingHaloContext;
        solver.splatRing(h.x, h.y, 0.036, 0.00018, h.color, 305 * h.power);
        this.pendingHaloContext = null;
        firedRing = true;
      }
    }

    if (this.ringCooldown > 0) {
      this.ringCooldown -= ctx.dt;
    }

    if (!isFiring) {
      return { firedRing };
    }

    const power = 0.35 + (ctx.wattage / 200) * 0.95;
    const heatBoost = 0.5 + ctx.coilHeat * 0.75;
    const spreadRad = ((ctx.airflowDeg * Math.PI) / 180) * 0.5;

    if (this.activeTrick === 'cloud') {
      // Volumetric Cloud Beast plume
      const rgb = this.resolveColor(ctx.color, ctx.time, (0.36 + power * 0.45) * heatBoost);
      const jitterAngle = (Math.sin(ctx.time * 23.0) * 0.55 + (Math.random() - 0.5) * 0.9) * spreadRad;
      const speed = (210 + ctx.wattage * 1.45) * heatBoost;
      const dx = Math.sin(jitterAngle) * speed;
      const dy = Math.cos(jitterAngle) * speed;
      const radius = 0.0022 + (ctx.airflowDeg / 65) * 0.0034;

      solver.splat(
        ctx.nozzleX + (Math.random() - 0.5) * 0.014,
        ctx.nozzleY,
        dx,
        dy,
        rgb,
        radius
      );

      // Secondary flanking micro-plumes on wide DTL airflow
      if (ctx.airflowDeg > 35) {
        const sideColor: [number, number, number] = [rgb[0] * 0.55, rgb[1] * 0.55, rgb[2] * 0.55];
        solver.splat(
          ctx.nozzleX - 0.015,
          ctx.nozzleY + 0.008,
          dx - 42,
          dy * 0.85,
          sideColor,
          radius * 0.75
        );
        solver.splat(
          ctx.nozzleX + 0.015,
          ctx.nozzleY + 0.008,
          dx + 42,
          dy * 0.85,
          sideColor,
          radius * 0.75
        );
      }
    } else if (this.activeTrick === 'oring' && this.ringCooldown <= 0) {
      const rgb = this.resolveColor(ctx.color, ctx.time, 0.9 + power * 0.4);
      solver.splatRing(
        ctx.nozzleX,
        ctx.nozzleY + 0.04,
        0.048 + (ctx.airflowDeg / 65) * 0.018,
        0.00022,
        rgb,
        245 * power
      );
      this.ringCooldown = 0.44;
      firedRing = true;
    } else if (this.activeTrick === 'double-halo' && this.ringCooldown <= 0) {
      const res = this.onFirePress(solver, ctx);
      firedRing = res.firedRing;
    } else if (this.activeTrick === 'tornado') {
      // Emit dense feed plume from nozzle + spin localized vortex funnel in center
      const rgb = this.resolveColor(ctx.color, ctx.time, (0.38 + power * 0.4) * heatBoost);
      const orbitX = Math.cos(ctx.time * 14.0) * 0.025;
      solver.splat(
        ctx.nozzleX + orbitX,
        ctx.nozzleY + 0.01,
        Math.sin(ctx.time * 14.0) * 140,
        (240 + ctx.wattage * 1.1) * heatBoost,
        rgb,
        0.0032
      );

      // Multi-tier tornado vortex column rising through center of stage
      const swirlPower = (165 + ctx.wattage * 0.9) * heatBoost;
      solver.splatVortex(0.5, 0.34, 0.016, swirlPower, 130 * heatBoost);
      solver.splatVortex(0.5 + Math.sin(ctx.time * 4.5) * 0.018, 0.52, 0.024, swirlPower * 1.15, 115 * heatBoost);
      solver.splatVortex(0.5 - Math.sin(ctx.time * 3.8) * 0.022, 0.68, 0.032, swirlPower * 0.95, 85 * heatBoost);
    }

    return { firedRing };
  }
}
