# Fantas mvegallery

An editorial moving-image gallery — interior architecture, objects and images.

**Live site:** https://achikko111.github.io/Fantas-mvegallery/

## Overview

A static single-page gallery published with GitHub Pages (no build step). The animation engine ports the design language of an editorial portfolio: a diamond-shaped intro assembled from the project images, a vertical slider with speed-driven fisheye distortion on the centered image, and a staggered grid view.

- **Stack:** vanilla HTML/CSS/ES modules. `gsap`, `lenis` and `ogl` are vendored locally in `vendor/` (no CDN dependency).
- **Animation:** one GSAP ticker drives both Lenis smooth scroll and the OGL renderer. Images are OGL planes (32×32) with custom vertex/fragment shaders.
- **Content:** 30 projects across 5 categories, defined in `data.js`.

## Structure

```
index.html      page structure
styles.css      layout and HUD
main.js         animation engine and interactions
data.js         content configuration (edit this to change projects)
vendor/         gsap / lenis / ogl (local ES modules)
assets/         01.jpg – 30.jpg project images
```

## Replacing the images

The images in `assets/` are temporary placeholders. To use your own, overwrite the same filenames (`01.jpg` … `30.jpg`) — no code changes needed. Each image appears in four places automatically: the diamond intro, the vertical slider, the grid view, and the project detail hero. If you use different filenames, update the `image` field in `data.js`.

## Local preview

```bash
cd Fantas-mvegallery
python -m http.server 8000
# open http://localhost:8000
```

## Notes

- GitHub Pages serves from the `main` branch root; pushes deploy automatically.
- The site is static only — no backend, no database, no form endpoints.
- Respect image and font licensing when replacing placeholder assets for public use.

## Version

- `site-v1` — initial published version (2026-12-14).

## Android app releases · 同映（双人电影学期胶卷）

**当前版本：`v0.2.4-7`（0.2.4+7）** — [下载 APK](https://github.com/achikko111/Fantas-mvegallery/releases/download/v0.2.4-7/Together-film-diary-0.2.4-arm64.apk) · 1 个 Release

| 标签 | 版本 | 日期 | 说明 |
|---|---|---|---|
| `v0.2.4-7`（当前） | 0.2.4+7 | 2026-12-24 | 3D 相机精致化与待机斜视角、动画流畅度优化、四种复古相纸与原比例海报灯箱、月/天书写下划线 |

安装：下载 `Together-film-diary-0.2.4-arm64.apk`（arm64-v8a，Android 7.0+，debug 签名）覆盖安装即可，同签名可直接升级且保留本地数据。校验文件见 Release 附件 `SHA256SUMS.txt`。

SHA-256：`e07c1749a09e2010ad36f622da18b90fad8aca349c06735bd812685c6cc1639b`
