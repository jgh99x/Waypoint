# Waypoint

A lightweight, mobile-first navigation web app with mapped ALPR camera awareness.

## Main workflow
- Enter a start and destination, or use GPS.
- Waypoint calculates a normal driving route using the public Valhalla routing demo.
- With camera avoidance enabled (default), it queries OpenStreetMap for mapped ALPR records near the route and asks Valhalla to exclude the nearest roads at those locations.
- It checks the adjusted route again, displays mapped camera markers, and provides turn-by-turn steps.

## Camera data and attribution
Camera locations are queried from OpenStreetMap using the surveillance:type=ALPR tag. The data is crowdsourced and is not an official Flock Safety installation registry. Manufacturer labels are shown when available; an ALPR record without a manufacturer label is not represented as a confirmed Flock Safety device.

Attribution: Camera locations: DeFlock volunteers and OpenStreetMap contributors (ODbL), via FlockHopper (dontgetflocked.com). The underlying OSM database is incomplete and may be outdated. An unmapped camera may exist, and a mapped device may have moved or been removed.

## Routing and service limits
Routing uses the public Valhalla demo server at valhalla1.openstreetmap.de. Camera lookups use public Overpass API instances. Address search uses OpenStreetMap Nominatim. These are community/public services with fair-use limits and no uptime guarantee; this prototype is not a production navigation backend. Large journeys or dense camera areas may exceed public service limits.

Camera avoidance is best-effort against the mapped dataset: roads nearest to recorded camera points are passed as excluded locations to Valhalla, and the returned route is checked against the retrieved camera points. This cannot guarantee that every camera is known, correctly tagged, currently present, or avoided. Always review the map and route.

## GitHub Pages
The repository includes a GitHub Actions workflow for deployment. Pushes to main trigger a Pages deployment.

## Privacy
GPS is requested only when the user taps Use GPS. Coordinates are used in the browser to geocode/route and are sent to the selected public map, geocoding, camera-data, and routing services to perform those requests. There is no Waypoint account or application-owned location history.

No license has been selected; all rights reserved by default.