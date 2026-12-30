import { useEffect, useRef, useState, useMemo, useSyncExternalStore } from "react"
import { useTheme } from "next-themes"
import { MapContainer, TileLayer, Marker, Polyline, ZoomControl, useMap } from "react-leaflet"
import { AnimatePresence, MotionConfig, motion } from "motion/react"
import {
  Sun,
  Cloud,
  CloudRain,
  CloudLightning,
  CloudFog,
  CloudDrizzle,
  CloudSnow,
  Settings,
  TriangleAlert,
  type LucideIcon
} from "lucide-react"
import L from "leaflet"

import { GlassDialog, SegmentedControl } from "@/components/ui/components"
import { Logo } from "@/components/ui/logo"
import { Panel } from "@/components/ui/panel"
import { Scrubber } from "@/components/ui/scrubber"
import { WindArrow } from "@/components/ui/wind-arrow"
import { WindProfile } from "@/components/ui/wind-profile"

// Free Map Tile Providers (No API key required, no watermarks)
const MAP_TILES = {
  osm: {
    name: "Standard",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  },
  cyclosm: {
    name: "Cycling",
    url: "https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | <a href="https://www.cyclosm.org">CyclOSM</a>'
  }
}

// Route Point Interface
interface RoutePoint {
  lat: number;
  lon: number;
  ele: number;
  distanceKm?: number;
  distanceMi?: number;
}

interface WeatherData {
  windMph: number;
  windKph: number;
  windDir: number;
  temp: number;
  weatherText: string;
  WeatherIcon: LucideIcon;
}

// Weather for one set of stops. data is null when the request failed.
interface WeatherResult {
  stops: number[];
  data: WeatherData[] | null;
}

function getWeatherDetails(code: number) {
  if (code === 0) return { text: "Clear sky", Icon: Sun }
  if (code === 1 || code === 2 || code === 3) return { text: "Partly cloudy", Icon: Cloud }
  if (code === 45 || code === 48) return { text: "Fog", Icon: CloudFog }
  if (code >= 51 && code <= 57) return { text: "Drizzle", Icon: CloudDrizzle }
  if (code >= 61 && code <= 67) return { text: "Rain", Icon: CloudRain }
  if (code >= 71 && code <= 77) return { text: "Snow", Icon: CloudSnow }
  if (code >= 80 && code <= 82) return { text: "Rain showers", Icon: CloudRain }
  if (code >= 85 && code <= 86) return { text: "Snow showers", Icon: CloudSnow }
  if (code >= 95 && code <= 99) return { text: "Thunderstorm", Icon: CloudLightning }
  return { text: "Cloudy", Icon: Cloud }
}

// Location dot. The arrow sits upwind and points at the rider, so it shows where the wind hits from.
function createMarkerIcon(windFrom: number | null) {
  const arrow = windFrom === null ? "" : `
    <div class="vv-marker-wind" style="transform: rotate(${windFrom}deg)">
      <svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 22 5 3 12 7 19 3Z"/></svg>
    </div>`;
  return L.divIcon({
    className: "custom-div-marker",
    html: `${arrow}<div class="vv-marker"></div>`,
    iconSize: [80, 80],
    iconAnchor: [40, 40],
  });
}

// Helper: Haversine distance in km
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Helper: Cardinal Direction from Degree
function getCardinalDirection(angle: number): string {
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(((angle %= 360) < 0 ? angle + 360 : angle) / 22.5) % 16;
  return directions[index];
}

// GPX XML Parser
function parseGPX(text: string): RoutePoint[] {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(text, "text/xml");
  
  let pointsEl = xmlDoc.getElementsByTagName("trkpt");
  if (pointsEl.length === 0) {
    pointsEl = xmlDoc.getElementsByTagName("rtept");
  }
  if (pointsEl.length === 0) {
    pointsEl = xmlDoc.getElementsByTagName("wpt");
  }
  
  const points: RoutePoint[] = [];
  for (let i = 0; i < pointsEl.length; i++) {
    const el = pointsEl[i];
    const latAttr = el.getAttribute("lat");
    const lonAttr = el.getAttribute("lon");
    if (latAttr && lonAttr) {
      const lat = parseFloat(latAttr);
      const lon = parseFloat(lonAttr);
      const eleEl = el.getElementsByTagName("ele")[0];
      const ele = eleEl ? parseFloat(eleEl.textContent || "0") : 0;
      points.push({ lat, lon, ele });
    }
  }
  return points;
}

// Space to keep clear around the route: the panel covers the map's left when it
// floats beside it, and its bottom edge when stacked or lowered.
function mapInsets(map: L.Map) {
  const box = map.getContainer().getBoundingClientRect();
  const panel = document.querySelector("main")?.getBoundingClientRect();
  const beside = panel !== undefined && panel.top < box.top + box.height / 2 && panel.right < box.right;
  const covered = panel ? Math.max(box.bottom - panel.top, 0) : 0;
  return {
    paddingTopLeft: [beside ? panel.right - box.left + 40 : 40, 32] as L.PointTuple,
    paddingBottomRight: [48, beside ? 32 : covered + 24] as L.PointTuple,
  };
}

// Phones, either way up. Tablets start at about 600px wide, and have room for the panel.
// Matches the .panel-handle rule in index.css.
const phoneQuery = window.matchMedia("(max-width: 599px), (max-height: 500px) and (orientation: landscape)");
const onPhoneChange = (notify: () => void) => {
  phoneQuery.addEventListener("change", notify);
  return () => phoneQuery.removeEventListener("change", notify);
};
const isPhone = () => phoneQuery.matches;

// Frames the whole route when it loads or the map changes size, then moves only
// if the marker would leave view
function MapController({
  points,
  activePoint,
  panelLowered
}: {
  points: RoutePoint[];
  activePoint: RoutePoint | null;
  panelLowered: boolean;
}) {
  const map = useMap();
  const reframe = useRef<() => void>(undefined);

  useEffect(() => {
    const container = map.getContainer();
    let movedByHand = false;
    const markMoved = () => { movedByHand = true; };

    const fit = (animate: boolean) => {
      if (points.length === 0 || movedByHand) return;
      map.fitBounds(L.latLngBounds(points.map(p => [p.lat, p.lon])), { ...mapInsets(map), animate });
    };

    let width = container.clientWidth;
    let refit = 0;
    map.invalidateSize({ animate: false });
    fit(false);

    // Waits for the panel to stop moving, then glides to the new framing
    reframe.current = () => {
      window.clearTimeout(refit);
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      refit = window.setTimeout(() => fit(!calm), 500);
    };

    const observer = new ResizeObserver(() => {
      if (container.clientWidth !== width) {
        width = container.clientWidth;
        map.invalidateSize({ animate: false });
        fit(false);
        reframe.current?.(); // in case the panel was moving too
        return;
      }
      // Only the height changed, as when the panel is lowered: hold the map still meanwhile
      map.invalidateSize({ pan: false });
      reframe.current?.();
    });
    observer.observe(container);
    container.addEventListener("pointerdown", markMoved);
    container.addEventListener("wheel", markMoved, { passive: true });
    return () => {
      observer.disconnect();
      window.clearTimeout(refit);
      container.removeEventListener("pointerdown", markMoved);
      container.removeEventListener("wheel", markMoved);
    };
  }, [points, map]);

  // Beside the map, the panel moves without resizing it
  useEffect(() => {
    reframe.current?.();
  }, [panelLowered]);

  useEffect(() => {
    if (activePoint) map.panInside([activePoint.lat, activePoint.lon], mapInsets(map));
  }, [activePoint, map]);

  return null;
}

export default function App() {
  const { theme, setTheme } = useTheme()
  const [settingsOpen, setSettingsOpen] = useState(false)
  
  // State variables (Starts empty with no default route loaded)
  const [routePoints, setRoutePoints] = useState<RoutePoint[]>([]);
  const [locationName, setLocationName] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [panelLowered, setPanelLowered] = useState(false);
  const [mapUncovered, setMapUncovered] = useState(0);
  const onPhone = useSyncExternalStore(onPhoneChange, isPhone);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [windUnit, setWindUnit] = useState<'mph' | 'kph'>('mph');
  const [weatherResult, setWeatherResult] = useState<WeatherResult | null>(null);
  const [weatherAttempt, setWeatherAttempt] = useState(0);
  const [mapStyle, setMapStyle] = useState<'osm' | 'cyclosm'>('osm');

  // Compute distance tracking along the route points
  const routePointsWithDetails = useMemo(() => {
    let totalDist = 0;
    return routePoints.map((pt, i) => {
      if (i > 0) {
        const prev = routePoints[i - 1];
        totalDist += calculateDistance(prev.lat, prev.lon, pt.lat, pt.lon);
      }
      return {
        ...pt,
        distanceKm: parseFloat(totalDist.toFixed(2)),
        distanceMi: parseFloat((totalDist * 0.621371).toFixed(2))
      };
    });
  }, [routePoints]);

  const activePoint = routePointsWithDetails[activeIndex] || null;

  // Compute 5-mile milestone point indices along the route
  const milestoneIndices = useMemo(() => {
    if (routePointsWithDetails.length === 0) return [];
    const step = 5; // miles
    const indices: number[] = [0];
    let nextTarget = step;
    
    for (let i = 0; i < routePointsWithDetails.length; i++) {
      const currentDist = routePointsWithDetails[i].distanceMi || 0;
      if (currentDist >= nextTarget) {
        const prevDist = routePointsWithDetails[i - 1]?.distanceMi || 0;
        const indexToAdd = (nextTarget - prevDist < currentDist - nextTarget) ? i - 1 : i;
        
        if (indices[indices.length - 1] !== indexToAdd) {
          indices.push(indexToAdd);
        }
        nextTarget += step;
      }
    }
    
    const lastIndex = routePointsWithDetails.length - 1;
    if (indices[indices.length - 1] !== lastIndex) {
      indices.push(lastIndex);
    }
    return indices;
  }, [routePointsWithDetails]);

  // Derived index of the active point inside milestoneIndices
  const milestoneActiveIndex = useMemo(() => {
    const idx = milestoneIndices.indexOf(activeIndex);
    return idx !== -1 ? idx : 0;
  }, [activeIndex, milestoneIndices]);

  // Fetch current weather for every stop from Open-Meteo
  useEffect(() => {
    if (milestoneIndices.length === 0) return;
    let cancelled = false;

    const fetchRouteWeather = async () => {
      try {
        const stops = milestoneIndices.map(idx => routePointsWithDetails[idx]);
        const lats = stops.map(m => m.lat).join(",");
        const lons = stops.map(m => m.lon).join(",");
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current_weather=true`);
        if (!res.ok) throw new Error(`Open-Meteo returned ${res.status}`);

        const json = await res.json();
        const results = Array.isArray(json) ? json : [json];
        if (results.length !== stops.length) throw new Error("Open-Meteo returned an incomplete forecast");

        const data: WeatherData[] = results.map((item) => {
          const cw = item.current_weather;
          const details = getWeatherDetails(cw.weathercode);
          return {
            windMph: cw.windspeed * 0.6213711,
            windKph: cw.windspeed,
            windDir: cw.winddirection,
            temp: cw.temperature,
            weatherText: details.text,
            WeatherIcon: details.Icon
          };
        });
        if (!cancelled) setWeatherResult({ stops: milestoneIndices, data });
      } catch (err) {
        console.error(err);
        if (!cancelled) setWeatherResult({ stops: milestoneIndices, data: null });
      }
    };

    fetchRouteWeather();
    return () => { cancelled = true; };
  }, [routePointsWithDetails, milestoneIndices, weatherAttempt]);

  const handleRetryWeather = () => {
    setWeatherResult(null);
    setWeatherAttempt(n => n + 1);
  };

  // Geocode location names based on track coordinates
  const reverseGeocode = async (lat: number, lon: number) => {
    try {
      const res = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      if (res.ok) {
        const data = await res.json();
        const name = data.city || data.locality || data.village || data.admin1 || "Custom Route";
        setLocationName(name);
      }
    } catch {
      setLocationName("Custom Route");
    }
  };

  // Drag and drop file handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    setErrorMessage(null);
    setPanelLowered(false); // so the new route, or what went wrong, can be seen
    
    const file = e.dataTransfer.files[0];
    if (file && file.name.endsWith(".gpx")) {
      processGPXFile(file);
    } else {
      setErrorMessage("That isn't a GPX file. Choose one ending in .gpx.");
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMessage(null);
    const file = e.target.files?.[0];
    if (file) {
      setPanelLowered(false);
      processGPXFile(file);
    }
    e.target.value = ""; // so the same file can be chosen again
  };

  const processGPXFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      try {
        const points = parseGPX(text);
        if (points.length === 0) {
          throw new Error("This GPX file has no route points in it.");
        }
        setRoutePoints(points);
        setActiveIndex(0);
        
        // Use XML parsed name if available, otherwise geocode
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, "text/xml");
        const gpxName = xmlDoc.getElementsByTagName("name")[0]?.textContent;
        if (gpxName && gpxName.trim().length > 0) {
          setLocationName(gpxName);
        } else {
          reverseGeocode(points[0].lat, points[0].lon);
        }
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : "This GPX file couldn't be read.");
      }
    };
    reader.readAsText(file);
  };

  // Jump the timeline back to the start of the route
  const handleBackToStart = () => setActiveIndex(0);

  // Clear route state back to empty
  const handleClearRoute = () => {
    setRoutePoints([]);
    setPanelLowered(false);
    setLocationName("");
    setActiveIndex(0);
    setErrorMessage(null);
  };

  // A result only counts for the route it was fetched for
  const currentResult = weatherResult?.stops === milestoneIndices ? weatherResult : null;
  const stopWeather = currentResult?.data ?? null;
  const weather = stopWeather?.[milestoneActiveIndex] ?? null;
  const weatherFailed = currentResult !== null && currentResult.data === null;

  const markerIcon = useMemo(() => createMarkerIcon(weather?.windDir ?? null), [weather?.windDir]);

  const speedOf = (w: WeatherData) => (windUnit === 'mph' ? w.windMph : w.windKph);
  const unitLabel = windUnit === 'mph' ? 'mph' : 'km/h';
  const totalMi = (routePointsWithDetails[routePointsWithDetails.length - 1]?.distanceMi || 0).toFixed(1);
  const activeMi = (activePoint?.distanceMi || 0).toFixed(1);

  const stopName = (stop: number) => {
    if (stop === 0) return 'Start';
    if (stop === milestoneIndices.length - 1) return 'Finish';
    return `Mile ${Math.round(routePointsWithDetails[milestoneIndices[stop]]?.distanceMi || 0)}`;
  };
  const stopLabel = stopName(milestoneActiveIndex);

  const windiest = stopWeather
    ? stopWeather.reduce((best, w, i) => (w.windMph > stopWeather[best].windMph ? i : best), 0)
    : null;

  const fileInput = (
    <input type="file" accept=".gpx" onChange={handleFileChange} className="sr-only" />
  );

  const fileError = (className: string) => (
    <AnimatePresence initial={false}>
      {errorMessage && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className={`section flex items-start gap-2 px-4 py-3 text-footnote text-label ${className}`}
        >
          <TriangleAlert className="mt-px h-4 w-4 shrink-0 text-red" strokeWidth={1.5} />
          <span>{errorMessage}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <MotionConfig reducedMotion="user">
    <div onDragOver={handleDragOver} className="relative flex h-dvh flex-col overflow-hidden">

      {/* Map */}
      <div className="relative z-0 min-h-0 w-full flex-1 side:absolute side:inset-0">
        <div className="absolute inset-0" style={{ bottom: -mapUncovered }}>
        <MapContainer
          center={[52.3364, -2.0598]}
          zoom={12}
          className="h-full w-full"
          zoomControl={false}
          attributionControl={true}
        >
          <ZoomControl position="topright" />
          <TileLayer
            key={mapStyle}
            url={MAP_TILES[mapStyle].url}
            attribution={MAP_TILES[mapStyle].attribution}
          />

          {activePoint && (
            <>
              <Polyline
                positions={routePoints.map(p => [p.lat, p.lon])}
                pathOptions={{ className: "vv-route-casing", weight: 7, opacity: 0.9, lineCap: "round", lineJoin: "round" }}
              />
              <Polyline
                positions={routePoints.map(p => [p.lat, p.lon])}
                pathOptions={{ className: "vv-route", weight: 4, opacity: 1, lineCap: "round", lineJoin: "round" }}
              />
              <Marker
                position={[activePoint.lat, activePoint.lon]}
                icon={markerIcon}
                interactive={false}
                keyboard={false}
              />
            </>
          )}
          <MapController points={routePoints} activePoint={activePoint} panelLowered={panelLowered} />
        </MapContainer>
        </div>
      </div>

      {/* Panel: a sheet under the map on phones, floating over it elsewhere. The screen never
          scrolls; the panel itself can as a last resort, e.g. with very large text. */}
      <Panel
        canLower={onPhone}
        lowered={panelLowered}
        onLoweredChange={setPanelLowered}
        onUncover={setMapUncovered}
        header={
        <header className={activePoint ? "panel-header has-route" : "panel-header"}>
          <h1 className="flex items-center gap-1.5 text-footnote font-semibold [grid-area:brand] roomy:gap-2 roomy:text-subhead">
            <span className="logo-spin">
              <Logo className="h-3.5 w-auto roomy:h-4" />
            </span>
            VeloVelocity
          </h1>
          <div className="[grid-area:settings]">
          <GlassDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            title="Settings"
            trigger={
              <button
                className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fill-3 text-label-2"
                aria-label="Settings"
              >
                <Settings className="h-4 w-4" strokeWidth={1.5} />
              </button>
            }
          >
            <div className="section divide-y divide-separator overflow-hidden">
              <div className="flex min-h-[52px] items-center justify-between gap-4 px-4 py-2">
                <span className="text-subhead">Wind speed</span>
                <SegmentedControl
                  id="unit"
                  label="Wind speed unit"
                  value={windUnit}
                  onChange={setWindUnit}
                  options={[{ value: 'mph', label: 'mph' }, { value: 'kph', label: 'km/h' }]}
                />
              </div>
              <div className="flex min-h-[52px] items-center justify-between gap-4 px-4 py-2">
                <span className="text-subhead">Map</span>
                <SegmentedControl
                  id="map"
                  label="Map style"
                  value={mapStyle}
                  onChange={setMapStyle}
                  options={[{ value: 'osm', label: 'Standard' }, { value: 'cyclosm', label: 'Cycling' }]}
                />
              </div>
              <div className="flex min-h-[52px] items-center justify-between gap-4 px-4 py-2">
                <span className="text-subhead">Appearance</span>
                <SegmentedControl
                  id="theme"
                  label="Appearance"
                  value={theme as 'light' | 'dark' | 'system' | undefined}
                  onChange={setTheme}
                  options={[
                    { value: 'light', label: 'Light' },
                    { value: 'dark', label: 'Dark' },
                    { value: 'system', label: 'Auto' }
                  ]}
                />
              </div>
            </div>
            <p className="text-footnote px-4 pb-2 pt-2 text-label-2">
              Auto matches your device
            </p>
            {/* 0.8em keeps this 20% smaller than the footnote above. Opening settings re-renders, so the year stays current. */}
            {/* The uneven padding is deliberate: it puts the keyline midway between the baseline above and the capitals below. */}
            <p className="text-footnote border-t border-separator pb-1 pt-1.5 text-center text-label-2">
              <span className="text-[0.8em]">Richard Ellis | {new Date().getFullYear()}</span>
            </p>
          </GlassDialog>
          </div>

          {activePoint && (
            <>
              <h2 className="truncate text-headline [grid-area:title] roomy:mt-2 roomy:text-[1.5rem]" title={locationName}>
                {locationName || "Your route"}
              </h2>
              <div className="flex gap-2 [grid-area:actions] roomy:mt-3">
                <label className="btn btn-quiet press">
                  Change<span className="hidden roomy:inline">&nbsp;route</span>
                  {fileInput}
                </label>
                <button onClick={handleClearRoute} className="btn btn-quiet press">Clear</button>
              </div>
            </>
          )}
        </header>
        }
      >

        {/* Invitation to choose a route */}
        {!activePoint && (
          <div className="px-3 pb-3 pt-3 roomy:pt-4">
            <h2 className="text-title1">See the wind along your ride</h2>
            <p className="text-subhead mt-2 text-label-2">
              Open a GPX route to get the current wind at the start, every 5 miles and the finish.
            </p>
            <label className="btn btn-primary press mt-5 w-full">
              Choose GPX file
              {fileInput}
            </label>
          </div>
        )}

        <div className="short:hidden">{fileError("mb-3")}</div>

        {activePoint && (
          <div className="flex flex-col gap-2 roomy:gap-3">

            {/* Wind at the selected stop */}
            <section className="section p-3 roomy:p-4" aria-label="Wind at this stop">
              {weather ? (
                <div className="reading">
                  <p className="text-footnote text-label-2 [grid-area:label]">Wind now</p>
                  <p className="flex items-baseline gap-2 [grid-area:speed]">
                    <span className="text-hero text-[4rem] short:text-[3rem] roomy:text-[5.5rem]">{speedOf(weather).toFixed(1)}</span>
                    <span className="text-body text-label-2">{unitLabel}</span>
                  </p>
                  <div className="flex flex-col items-end gap-1 self-end pb-1 [grid-area:direction] short:flex-row short:items-center short:gap-2 roomy:pb-2">
                    <WindArrow from={weather.windDir} size={24} />
                    <span className="text-subhead whitespace-nowrap font-medium">
                      From {getCardinalDirection(weather.windDir)}
                    </span>
                  </div>
                  <div className="reading-weather">
                    <span className="flex items-center gap-2">
                      <weather.WeatherIcon className="h-4 w-4 text-label-2" strokeWidth={1.5} />
                      {weather.weatherText}
                    </span>
                    <span className="tabular-nums">{weather.temp.toFixed(1)}°C</span>
                  </div>
                </div>
              ) : weatherFailed ? (
                <div role="alert">
                  <p className="text-headline">No wind data</p>
                  <p className="text-subhead mt-1 text-label-2">
                    The weather service didn't respond
                  </p>
                  <button onClick={handleRetryWeather} className="btn btn-quiet press mt-2 roomy:mt-4">Try again</button>
                </div>
              ) : (
                <p className="text-subhead text-label-2" role="status">Getting the wind for this route…</p>
              )}
            </section>

            {/* The whole route: wind chart above the scrubber, on the same stops */}
            <section className="section px-4 pt-3 roomy:pb-1 roomy:pt-4" aria-label="Along the route">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 tabular-nums short:flex short:items-baseline short:gap-2">
                  <p className="text-headline">{stopLabel}</p>
                  <p className="text-footnote text-label-2 roomy:mt-1">
                    <span className="whitespace-nowrap">{activeMi} of {totalMi} mi</span>{" "}
                    <span className="whitespace-nowrap short:hidden">· {Math.round(activePoint.ele || 0)} m elevation</span>
                  </p>
                </div>
                {activeIndex !== 0 && (
                  <button onClick={handleBackToStart} className="btn btn-quiet press shrink-0">
                    Back to start
                  </button>
                )}
              </div>

              {stopWeather && windiest !== null && (
                <div className="mt-3 short:mt-2 roomy:mt-5">
                  <WindProfile
                    active={milestoneActiveIndex}
                    stops={stopWeather.map(w => ({ speed: speedOf(w), from: w.windDir }))}
                    label={`Wind along the route, strongest at ${stopName(windiest)}: ${speedOf(stopWeather[windiest]).toFixed(1)} ${unitLabel}`}
                  />
                </div>
              )}

              <Scrubber
                className="short:h-9 roomy:mt-1"
                label="Position along route"
                count={milestoneIndices.length}
                value={milestoneActiveIndex}
                valueText={`${stopLabel}, ${activeMi} of ${totalMi} miles`}
                onChange={(idx) => setActiveIndex(milestoneIndices[idx])}
              />

              {stopWeather && windiest !== null && (
                <p className="text-footnote pb-3 tabular-nums text-label-2 short:hidden">
                  Strongest {speedOf(stopWeather[windiest]).toFixed(1)} {unitLabel} at {stopName(windiest).toLowerCase()}
                </p>
              )}
            </section>
          </div>
        )}
      </Panel>

      {/* On a sideways phone the panel has no room for errors, so they sit over the map */}
      <div className="absolute bottom-8 left-[calc(max(8px,env(safe-area-inset-left))+352px)] right-3 z-20 hidden short:block">
        {fileError("glass-thick")}
      </div>

      {/* Drag & drop overlay */}
      <AnimatePresence>
        {isDragging && (
          <motion.div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-6"
          >
            <div className="glass-thick squircle pointer-events-none max-w-sm p-8 text-center">
              <h3 className="text-title1">Drop to open</h3>
              <p className="text-subhead mt-2 text-label-2">
                The route and its wind load straight away
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
    </MotionConfig>
  )
}
