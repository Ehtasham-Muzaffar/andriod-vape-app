# VAPORFLOW 3D

**Interactive Digital Fluid-Physics & ASMR Vapor Toy** built with **Vite + TypeScript + Three.js + Custom WebGL2 Navier-Stokes GLSL Shaders + Tailwind CSS + Capacitor Android**.

Zero external `.glb` models, zero `.mp3` files, and zero React re-renders inside the 60fps `requestAnimationFrame` loop.

## Key Features
- **Real-Time WebGL2 Eulerian Fluid Physics (`src/engine/FluidSolver.ts`)**: Ping-pong framebuffer advection, curl, vorticity confinement, Jacobi pressure solver, gyroscope-tilted buoyancy, touch slicing, and optional microphone "Blow-to-Disperse" wind jets.
- **Procedural PBR 3D Hardware Mod (`src/engine/ModRenderer.ts`)**: Machined industrial chassis with dynamic CanvasTexture OLED display, rotating airflow valve ring, glowing internal copper coil, studio PMREM reflections, and **8 unlockable luxury skins** (*Obsidian Carbon*, *Brushed Titanium*, *24K Dubai Gold*, *Cyberpunk Prism*, *Damascus Steel*, *Frosted Quartz*, *Stealth Emerald*, *Solar Plasma*).
- **Smoke Tricks & Aurora Palettes (`src/engine/TrickController.ts`)**: *Cloud Beast*, *O-Ring Shooter*, *Double Halo*, and *Tornado Vortex* with 6 vapor color palettes including *Chromatic Rainbow*.
- **100% Procedural Web Audio ASMR & Haptics (`src/engine/VaporAudio.ts`)**: Real-time coil crackle & sizzle, airflow whoosh, O-ring sub-bass pop, post-fire air-purge hiss, and synchronized Android Capacitor Haptics.
- **Sparks Progression & AdMob (`src/services/AdManager.ts`)**: Organic *Vapor Sparks* rewards plus Capacitor AdMob Rewarded Video hooks (with a 2-second web preview fallback).

---

## Run Locally in Browser
```bash
npm install && npm run dev
```
Open `http://localhost:5173` — hold **FIRE** (or press **Spacebar**) and drag anywhere on the canvas to slice and sculpt the fluid vapor.

---

## Build & Compile Native Android APK (Capacitor)
```bash
npm run build && npx cap add android && npx cap sync
```
Then open the native Android project in Android Studio to run on a device or build a release APK / AAB:
```bash
npx cap open android
```

### Play Store Metadata Note
All UI copy and app metadata (`com.vaporflow.simulator3d`) are framed strictly as an interactive **Digital Fluid-Physics & ASMR Vapor Toy** with no nicotine, tobacco, or real-world smoking claims.
