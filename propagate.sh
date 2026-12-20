#!/usr/bin/env bash
# Sync the shared front-end assets from their canonical copies out to every
# Carino site. Each site keeps its OWN local copy — there is no CDN and no
# cross-site runtime dependency, so every site works standalone/offline.
# Run this after editing a canonical file.
#
#   canonical carino-clock.js  = Carino-Systems/carino-clock.js  (this repo)
#   canonical carino-navbar.js = ../CVE/carino-navbar.js
#   canonical carino-diag.js   = ../Topo/carino-diag.js  (kept there; Topo itself no longer loads it)
#   canonical carino-anim.*    = ../Branding/carino-anim.{css,js}
#   canonical carino-lang.js   = Carino-Systems/carino-lang.js  (this repo)
#   canonical carino-bridge.js = ../Quote/carino-bridge.js
#   canonical carino-ui.{css,js} = ../Branding/carino-ui.{css,js}
#   canonical carino-fx.js     = ../Currency/carino-fx.js
#   canonical carino-pdf.js    = ../Branding/carino-pdf.js (+ carino-html2canvas.js, html2canvas 1.4.1, MIT)
#   canonical carino-brochure.js = ../Branding/carino-brochure.js (+ Branding/documents/ template and fonts)
set -euo pipefail
cd "$(dirname "$0")/.."          # -> the folder holding all the sibling repos

CLOCK_SRC="Carino-Systems/carino-clock.js"
NAV_SRC="CVE/carino-navbar.js"
DIAG_SRC="Topo/carino-diag.js"
ANIM_CSS_SRC="Branding/carino-anim.css"
ANIM_JS_SRC="Branding/carino-anim.js"
LANG_SRC="Carino-Systems/carino-lang.js"
BRIDGE_SRC="Quote/carino-bridge.js"
FX_SRC="Currency/carino-fx.js"
UI_CSS_SRC="Branding/carino-ui.css"
UI_JS_SRC="Branding/carino-ui.js"
THEME_CSS_SRC="Branding/carino-theme.css"
THEME_JS_SRC="Branding/carino-theme.js"
PDF_SRC="Branding/carino-pdf.js"
H2C_SRC="Branding/carino-html2canvas.js"
BROCHURE_SRC="Branding/carino-brochure.js"

# Sites whose navbar IS the shared carino-navbar.js (it injects carino-clock.js).
GROUPA="Aldis-Lamp Branding CVE Quote Fiscal Hardware Hash Files \
NetplanConfig Topo Flow Compass \
SimpleCountdown Desk Kanban Password \
Vitae SimpleSetup SoftwareCatalog SyncSubsStudio Time Currency \
Fonts Ping Stocks Test Offline Law Jellyfish Carino-Systems \
TV Teleprompter Learn Retina DICOM-editor Asobi MusicGrid CyberCity findmeadistro TM Donate"
# Ping, Stocks, Test, Offline, Law and Jellyfish ran the shared navbar without
# being listed, so their copies had drifted; Carino-Systems carries it for
# legal.html only (the hub page itself keeps its inline navbar).

# Project pages that live in a subfolder of a non-web repo but still run the
# shared navbar. Same treatment as GROUPA — they were drifting because nothing
# copied to them.
SUBSITES="Carino-DICOM/docs Carino-DICOM/pacs/web Carino-DICOM/pacs/web/editor Custom-Images/docs Atrium/docs Cerberus/site Awards/static Clinic/site"

# Sites with bespoke navbars that pull in carino-clock.js via a <script> tag.
# (TV, Retina, DICOM-editor, Learn, Asobi and MusicGrid moved to the shared navbar
# with the page-type work, 2026-10; Teleprompter and CyberCity joined then too.)
BESPOKE=""  # MultiWeb, the last one, was deleted 2026-10-29

# Network-oriented sites that also carry the opt-in Sys. Status panel
# (public IPv4/IPv6, ISP, connection type, RTT). This is the in-navbar
# replacement for the retired standalone IP-lookup site, so a network tool no longer
# needs its own subdomain for it. Add a site here ONLY after adding
# <script src="carino-diag.js" defer></script> after its navbar tag.
# Topo dropped the panel 2026-11-03 but still holds the canonical file;
# NetplanConfig dropped it 2026-11-04.
DIAG="Hardware"

# Sites carrying the per-section animations (carino-anim.css + carino-anim.js).
# Branding is the canonical source and documents them; the hub uses one under
# each section's cards. Add a site here only once it actually renders one.
ANIM="Branding Carino-Systems"

# Sites carrying the language switcher, and sites carrying the file-handoff
# bridge. Both were hand-copied until now, which is why they are discovered
# rather than listed: any site that already has the file gets the current one.
# The bridge especially — it carries tax identifiers between origins, and its
# seven copies had already begun to drift.

# Every copy of a shared file, at any depth under the sibling repos (.git and
# node_modules skipped), one path per line, sorted. Fixed-depth globs missed
# copies further down (Carino-DICOM/pacs/web, Cerberus/web/dist/assets,
# beelink/services/licence/static/carino), and those fell behind unnoticed.
copies() {
  find . -mindepth 2 \( -name .git -o -name node_modules \) -prune -o -type f -name "$1" -print |
    sed 's|^\./||' | LC_ALL=C sort
}

echo "Propagating shared navbar assets (local copies, no CDN)…"
# -ef guards skip copying a canonical file onto itself (CVE is the navbar source
# but also carries the shared navbar; a plain cp of a file onto itself errors).
for d in $GROUPA $SUBSITES; do
  [ -d "$d" ] || { echo "  skip $d (missing)"; continue; }
  [ "$d/carino-navbar.js" -ef "$NAV_SRC" ] || cp "$NAV_SRC" "$d/carino-navbar.js"
  [ "$d/carino-clock.js" -ef "$CLOCK_SRC" ] || cp "$CLOCK_SRC" "$d/carino-clock.js"
  # the language file travels with the navbar (it draws no button beside the
  # new one); the copies() loop below updates it again, which is harmless
  if [ -e "$d/carino-lang.js" ] && ! [ "$d/carino-lang.js" -ef "$LANG_SRC" ]; then cp "$LANG_SRC" "$d/carino-lang.js"; fi
  echo "  $d  (navbar + clock)"
done
for d in $BESPOKE; do
  [ -d "$d" ] || { echo "  skip $d (missing)"; continue; }
  [ "$d/carino-clock.js" -ef "$CLOCK_SRC" ] || cp "$CLOCK_SRC" "$d/carino-clock.js"
  echo "  $d  (clock)"
done
for d in $DIAG; do
  [ -d "$d" ] || { echo "  skip $d (missing)"; continue; }
  [ "$d/carino-diag.js" -ef "$DIAG_SRC" ] || cp "$DIAG_SRC" "$d/carino-diag.js"
  echo "  $d  (diag)"
done
while IFS= read -r f; do
  [ "$f" -ef "$LANG_SRC" ] || cp "$LANG_SRC" "$f"
  echo "  ${f%/carino-lang.js}  (lang)"
done < <(copies carino-lang.js)
# Shared exchange rates (latest ECB/Frankfurter, open.er-api.com for the gaps), one snapshot shared
# across *.carino.systems by cookie. Discovered: a site opts in by carrying the file.
while IFS= read -r f; do
  [ "$f" -ef "$FX_SRC" ] || cp "$FX_SRC" "$f"
  echo "  ${f%/carino-fx.js}  (fx)"
done < <(copies carino-fx.js)
while IFS= read -r f; do
  [ "$f" -ef "$BRIDGE_SRC" ] || cp "$BRIDGE_SRC" "$f"
  echo "  ${f%/carino-bridge.js}  (bridge)"
done < <(copies carino-bridge.js)
# The shared UI (tokens + production components, and their behaviour). A site
# opts in by carrying the file and linking it before its own stylesheet, so,
# like lang and bridge, it is discovered: any site that has it gets the current
# one. Adopting it is a per-site migration (its local :root and look-alike
# classes have to go at the same time), never a blind copy into every repo.
# Each file is updated where it already is: some static pages carry the
# stylesheet alone (Builds, Standards, carino-support, the PACS's manual copy),
# and adding a carino-ui.js they never load would only be noise.
while IFS= read -r f; do
  [ "$f" -ef "$UI_CSS_SRC" ] || cp "$UI_CSS_SRC" "$f"
  echo "  ${f%/carino-ui.css}  (ui)"
done < <(copies carino-ui.css)
while IFS= read -r f; do
  [ "$f" -ef "$UI_JS_SRC" ] || cp "$UI_JS_SRC" "$f"
done < <(copies carino-ui.js)
# The Colourful theme and its switch. Discovered like the shared UI: a site
# that carries carino-theme.css has adopted it (the no-flash snippet in its
# <head>, the script tag naming its marks) and gets the current pair.
while IFS= read -r f; do
  d="${f%/carino-theme.css}"
  [ "$f" -ef "$THEME_CSS_SRC" ] || cp "$THEME_CSS_SRC" "$f"
  [ "$d/carino-theme.js" -ef "$THEME_JS_SRC" ] || cp "$THEME_JS_SRC" "$d/carino-theme.js"
  echo "  $d  (theme)"
done < <(copies carino-theme.css)
# Every report's file as PDF or HTML (the preview's PDF | HTML switch). Discovered:
# a site that carries carino-pdf.js gets the current one and the html2canvas
# beside it, which it loads on the first PDF only.
while IFS= read -r f; do
  d="$(dirname "$f")"
  [ "$f" -ef "$PDF_SRC" ] || cp "$PDF_SRC" "$f"
  [ "$d/carino-html2canvas.js" -ef "$H2C_SRC" ] || cp "$H2C_SRC" "$d/carino-html2canvas.js"
  echo "  $d  (pdf)"
done < <(copies carino-pdf.js)
# Brochures (one-page Letter brochures and service offers, as Brochures' build.py writes them).
# Discovered: a site that carries carino-brochure.js gets the current one and, in documents/, the
# document template its pages are styled by and the template's fonts (with the Cyrillic subsets
# Russian brochures add).
while IFS= read -r f; do
  d="$(dirname "$f")"
  [ "$d" -ef Branding ] && continue
  [ "$f" -ef "$BROCHURE_SRC" ] || cp "$BROCHURE_SRC" "$f"
  mkdir -p "$d/documents/fonts"
  cp Branding/documents/plantilla-documento-blanco.html "$d/documents/"
  cp Branding/documents/fonts/* "$d/documents/fonts/"
  cp Branding/fonts/*-cyrillic.woff2 "$d/documents/fonts/"
  echo "  $d  (brochure)"
done < <(copies carino-brochure.js)
for d in $ANIM; do
  [ -d "$d" ] || { echo "  skip $d (missing)"; continue; }
  [ "$d/carino-anim.css" -ef "$ANIM_CSS_SRC" ] || cp "$ANIM_CSS_SRC" "$d/carino-anim.css"
  [ "$d/carino-anim.js" -ef "$ANIM_JS_SRC" ] || cp "$ANIM_JS_SRC" "$d/carino-anim.js"
  echo "  $d  (anim)"
done

# Carino-Systems (this repo) already holds the canonical carino-clock.js, and
# its navbar is inline (it owns the full Sys. Status dropdown, hardware rows
# included — carino-diag.js is the trimmed network-only port of it).
# Carino-DICOM/pacs/web ships a deliberately self-contained navbar (it runs
# offline, so the clock is inlined) — hand-maintained, left untouched here.
#
# Retired, deliberately absent: pentarch, AssemblyRoadmap and MetadataViewer
# never existed under those names; ip, Multisearch-index, ProcessFlow and
# SimpleTranscoding were removed from GitHub. Media and Metadata (merged into
# Files 2026-10-31; redirect stubs only, no shared files).

# A site with an offline service worker (today Fiscal, Aldis-Lamp and Files;
# found by the glob below) hashes what it ships into sw.js's
# VERSION; a copied file changes that hash, and an unchanged sw.js never
# reinstalls, so installed copies would keep the old files forever.
for sw in */tools/build_sw.py; do
  [ -f "$sw" ] || continue
  site="$(dirname "$(dirname "$sw")")"
  (cd "$site" && python3 -I tools/build_sw.py --check >/dev/null 2>&1 || { python3 -I tools/build_sw.py >/dev/null && echo "  $(basename "$site")  (sw.js rebuilt)"; })
done
echo "Done. ($(echo $GROUPA $SUBSITES | wc -w) group-A + $(echo $BESPOKE | wc -w) bespoke + $(echo $DIAG | wc -w) diag + $(echo $ANIM | wc -w) anim)"
