# iloveclean

**Less noise. More you.** An open-source Next.js studio for cleaning background noise from audio and video, with five degrees of reduction and before/after playback.

![The iloveclean studio](docs/studio.png)

## What it does

- Five progressive cleanup levels: Gentle, Balanced, Strong, Intense, Maximum.
- FFT noise reduction, optional rumble removal, and a soft noise gate for quieter pauses.
- Audio and video uploads up to 100 MB and 15 minutes; the server inspects actual media, not just file extensions.
- Original/cleaned comparison that keeps your playback position, seek controls, and waveforms when the browser can decode the file (up to 30 MB).
- WAV audio export and MP4 video export. H.264/HEVC video is copied without re-encoding; other video codecs are converted to H.264. The first audio and video tracks are used; subtitles, chapters, and metadata are omitted.
- Processing progress, cancellation, bounded uploads, two concurrent processing slots, two-minute upload and ten-minute process timeouts, and automatic temporary-file cleanup.
- No account, paid API, analytics, or third-party audio processing service.

This is **signal-processing noise reduction**, not AI source separation. It works best on steady hiss, fans, and room noise. Competing voices, music, and strong wind may remain. High levels can soften or distort speech. Listen to the result before sharing it.

## Run locally

Requirements: Node.js 22+ and FFmpeg/ffprobe on your PATH (with the `afftdn` filter).

```sh
# macOS
brew install ffmpeg
# Ubuntu / Debian
sudo apt-get install ffmpeg

git clone https://github.com/apreezofficial/iloveclean.git
cd iloveclean
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production build:

```sh
npm run build
npm start
```

Optional binary paths and temporary directory are described in [.env.example](.env.example). `/api/health` checks both binaries and the denoise filter.

## Docker

```sh
docker compose up --build
```

Open [localhost:3000](http://localhost:3000). The container includes FFmpeg and runs as a non-root user. Compose binds to localhost by default.

## Deploy on Pxxl

Import this repository with the root directory set to `/` and use its root `Dockerfile`. The single-stage build installs FFmpeg, includes development tools during compilation, then prunes them for production. No environment variables or third-party API keys are required.

- Application port: `3000` (or set `PORT` to match the host).
- Start command: use the Dockerfile default (`npm start`).
- Health-check path: `/api/health`.
- Run one instance; processing jobs are local to that instance.

If a deployment from an older commit reports `cp: cannot stat '/app/node_modules'`, redeploy the latest commit: the old multi-stage Dockerfile required cross-stage copies that that build runner could not resolve.

## How the cleanup works

The level selects an increasing `afftdn` noise-reduction amount and estimated noise floor, with a fixed noise floor at each level (adaptive tracking is disabled so it cannot override the selected strength). Rumble removal adds a high-pass filter from 85–145 Hz. Quieter pauses adds a soft gate after denoising. See [lib/filters.ts](lib/filters.ts) for the exact presets.

The API accepts a bounded multipart upload, probes the recording, starts FFmpeg without a shell, and exposes an unguessable job URL for polling and streaming the result. Downloads support HTTP byte ranges for seeking. FFmpeg input protocols and demuxers are restricted to prevent network playlist fetches. There are no user-supplied FFmpeg arguments.

## Privacy and deployment

Files are uploaded to **the server running the app**; processing is not in the browser. Run locally if you want media to stay on your computer. Source uploads are removed after successful processing. Results expire one hour after upload; a minute-by-minute sweep deletes expired files. Failed/cancelled jobs are removed immediately. Restarted servers remove abandoned files once their hour expires. The remove-file button cancels the job and deletes its files. Temporary directories use private permissions.

Use a **single long-running Node.js process** with a writable temporary disk, or the supplied Docker container. Jobs are held in memory and do not survive restarts. This implementation does not support multiple replicas or serverless hosting such as Vercel Functions. Put authentication, HTTPS, upload/request timeouts, and rate limits at your reverse proxy before exposing a shared instance publicly. The two-job limit protects one process, not a distributed deployment. Job URLs act as bearer secrets; do not share them.

## Install as an app

Use the browser’s install action, or the **Install app** button when your browser offers it. On iPhone/iPad, open in Safari and use Share → Add to Home Screen. Production uses HTTPS; localhost also supports development testing.

The manifest includes regular and maskable app icons plus an Apple touch icon. A service worker caches only the offline fallback and app icons. Uploads, job status, cleaned media, and downloads are never cached. Offline launches explain that cleanup requires a server connection; uploads are not queued. Worker updates activate after existing tabs close to avoid interrupting cleanup.

## Development and checks

```sh
npm run check                 # typecheck, unit tests, production build
npx playwright install chromium
npm run test:e2e              # production-server API + browser integration tests
```

Integration tests generate synthetic media with FFmpeg and verify measurable noise attenuation, audio/video export, playback comparison, range downloads, deletion, invalid inputs, missing audio, cross-origin rejection, and the mobile layout. They do not use personal recordings. CI runs the same checks on Node.js 22.

## Contributing

Issues and pull requests are welcome. Please include a reproducible case, expected behavior, and the relevant checks. Use synthetic or explicitly shareable media for bug reports. Avoid uploading private recordings or adding large binaries.

Possible next steps: neural speech enhancement, streaming multipart uploads, durable workers, authenticated multi-user storage, and additional export formats.

## Design

The black-and-white interface puts the cleanup studio in a centered column at 75% desktop width, capped at 1200px, with a minimal header and footer. The navigation links to [DRER](https://drer.apcodesphere.xyz).

The social preview uses the user-supplied 2336×1446 screenshot unchanged (`public/og-image.png`). Open Graph and Twitter metadata use a versioned URL to refresh the previous preview.

## License

[MIT](LICENSE). FFmpeg is a separately installed dependency with its own [licensing terms](https://ffmpeg.org/legal.html). Docker uses the Debian FFmpeg package; check its enabled codecs and distribution obligations when redistributing images.
