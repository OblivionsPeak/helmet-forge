# Helmet Forge

A browser workbench for iRacing helmet paints. Two modes:

- **Showroom** — load any `helmet_<id>.tga` and see it on a real 3D helmet with
  studio lighting. Orbit it, save a hero render, or export a 6-second turntable.
- **Design** — build a helmet paint from layers and export a game-ready TGA.

No build step, no dependencies, no terminal. Open `index.html` through any local
web server (ES modules need `http://`, not `file://`).

```
python -m http.server 4788
# then open http://localhost:4788/
```

## Why the 3D preview is trustworthy

iRacing helmet paints are a 1024×1024 (or 2048×2048) TGA atlas. The paintable
shell is the wide arch across the lower ~40% of the texture. The layout was
reverse-engineered from 48 real helmet paints in `Documents\iRacing\paint\`:

| Axis | Meaning |
|---|---|
| `u` | Azimuth. `0.5` is dead front, `0` and `1` are the back of the head. |
| `v` | Crown at the top of the arch, bottom rim at `v ≈ 0.985`. |

`js/geom.js` holds those constants. The preview mesh in `js/mesh.js` is
parameterised by the *same* coordinates, so its UVs land on the real atlas — the
3D view is showing the actual texture, not an approximation of it.

The eye port (`u` 0.304–0.696, `v` 0.787–0.873) was measured from the mean of
those 48 helmets and is shaded as glass in the preview.

## Why layers are evaluated in 3D

Every layer is a function of a point on the helmet, not a shape in UV space. A
"crown stripe" is a genuine plane through the helmet; a "halo" is a real ring at
a given height. They are rasterised into the atlas by walking texels, converting
each back to a 3D direction, and testing it. That is what stops stripes from
skewing when the atlas distorts, and it is why decals wrap correctly — each one
is sampled through a gnomonic projection about its own anchor.

## Files

| File | Role |
|---|---|
| `js/geom.js` | Atlas ↔ helmet-space mapping, aperture, per-texel LUT |
| `js/mesh.js` | Procedural helmet with matching UVs |
| `js/gl.js` | WebGL2 renderer — clearcoat, fresnel, glass eye port |
| `js/paint.js` | Layer rasteriser (band, split, spot, rays, checkers, gradient, flake, decal) |
| `js/tga.js` | TGA decode (RLE + raw, 24/32bpp) and 32-bit encode |
| `js/presets.js` | Ten starting points from the classic helmet vocabulary |
| `assets/plate.png` | Neutral base plate — visor, lining and trim, derived from the 48-helmet mean |
| `assets/demo-helmet.png` | Generated demo paint so Showroom has something to open on |

Drop your own paint at `assets/my-helmet.png` and Showroom opens on that instead.
That path is gitignored, so your helmet stays local and is never published.

Use **Base plate / Open helmet…** on one of your own TGAs to make the visor,
lining and trim match your install exactly.

## Install a design

Export the TGA and drop it in:

```
Documents\iRacing\paint\helmet_<yourCustomerID>.tga
```

iRacing picks it up at the next session load.

## Known limitations

- The shell mapping is modelled as cylindrical (azimuth × elevation). That is
  accurate across the front, sides and chin — verified against a real paint —
  but the **crown and the rear seam are approximate**. A faint seam is still
  visible looking straight at the back of the head. iRacing almost certainly
  maps the very top of the shell through a separate atlas island; this tool does
  not try to reproduce that.
- Design mode repaints the shell only. The visor strips are tinted, but the
  lining and trim pieces come from whatever base plate is loaded.
- The turntable exports WebM. Convert to MP4 if you want it to play everywhere.
- Not verified against the live sim yet — export a TGA and load a session to
  confirm the mapping end to end.
