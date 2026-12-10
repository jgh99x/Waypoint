# Waypoint

A lightweight, mobile-first browser navigation prototype.

## Features
- Start and destination address search using OpenStreetMap Nominatim
- Current location via browser GPS
- Standard driving route and maneuver list using the OSRM demo routing service
- Responsive map powered by Leaflet and OpenStreetMap
- Installable PWA shell

## GitHub Pages deployment
1. Open repository **Settings → Pages**.
2. Under Build and deployment, choose **Deploy from a branch**.
3. Choose **main** and **/(root)**, then Save.
4. Wait for GitHub Pages to publish the site.

## Service limitations
This prototype uses public community/demo endpoints. Nominatim and OSRM have usage limits and no uptime guarantee; do not use them as a production navigation backend. The map, address search, and routing require internet access. The service worker caches only the app shell.

Waypoint provides ordinary driving directions. It does not filter routes to avoid law-enforcement cameras or other public-safety infrastructure. Always obey traffic laws and posted signs.

No license has been selected; all rights reserved by default.