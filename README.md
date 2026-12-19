# ApplyTrack

Offline-first Linux application tracker under development. Use fictional jobs only. Reloading clears all jobs.

## Launch the desktop app

From the project root, run `./src-tauri/target/release/applytrack` to open the built desktop app directly. No development server is required.

For a system launcher on Ubuntu amd64, install the generated package and open ApplyTrack from the applications menu.

```bash
sudo apt install ./src-tauri/target/release/bundle/deb/ApplyTrack_0.1.0_amd64.deb
```

## Browser preview

Use Node 22.22+ and npm 11. Run `npm ci` on a clean checkout, then `npm run dev -- --host 127.0.0.1`. Open the address Vite prints. Stop it with Ctrl+C before starting Tauri.

## Ubuntu desktop build

Install a recent stable Rust toolchain including Cargo and the Ubuntu development packages.

```sh
sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev libssl-dev librsvg2-dev libxdo-dev libayatana-appindicator3-dev
npm run tauri dev
```

After stopping development mode, run `npm run tauri build`. Look in `src-tauri/target/release/bundle/deb/` for the installer.

See [progress and test plan](docs/PROGRESS.md).

## Local build environment

This checkout has an ignored `.native/` directory containing a local Rust toolchain, Ubuntu development libraries and Cargo cache. From the project root, use the following commands to rebuild with those dependencies. A fresh checkout needs the Ubuntu prerequisites above instead.

```bash
source .native/env
CARGO_NET_OFFLINE=true npm run tauri build
cd src-tauri
cargo test --locked --offline --release --features tauri/custom-protocol
cargo check --locked --offline --release --features tauri/custom-protocol
```

## Package check

From a fresh terminal in the project root with a graphical session, stop Vite and run the following with the specific package path if multiple builds exist.

```bash
scripts/check-package.sh src-tauri/target/release/bundle/deb/*.deb
```

The script requires desktop-file-utils. It extracts the package into a temporary directory, checks the desktop entry, icon and runtime libraries, then launches the packaged binary with isolated settings. With `--smoke-test`, React sends the native version back to Rust after mounting. Rust checks the version and closes the window. A normal launch stays open.
