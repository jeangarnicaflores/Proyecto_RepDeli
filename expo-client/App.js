import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Location from "expo-location";
import MapView, { Marker, Polyline } from "react-native-maps";
import { io } from "socket.io-client";
import {
  Alert,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Image,
  Platform,
  Animated,
  Easing,
  ActivityIndicator,
} from "react-native";
import Constants from "expo-constants";

const API_PORT = process.env.EXPO_PUBLIC_API_PORT || "3001";
const CONFIGURED_API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL;
const API_TIMEOUT_MS = Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS || 10000);
const GOOGLE_MAPS_API_KEY =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
  process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ||
  "";
const IS_EXPO_GO = Constants.appOwnership === "expo";

const getNotificationsModule = () => {
  if (IS_EXPO_GO) {
    return null;
  }

  try {
    return require("expo-notifications");
  } catch (_error) {
    return null;
  }
};

const normalizeApiBaseUrl = (url) => {
  const trimmedUrl = String(url || "")
    .trim()
    .replace(/\/+$/, "");

  if (!trimmedUrl) {
    return "";
  }

  return trimmedUrl.endsWith("/api/v1") ? trimmedUrl : `${trimmedUrl}/api/v1`;
};

const getHostFromExpoUri = (uri) => {
  if (!uri) {
    return null;
  }

  return String(uri)
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[/:]/)[0];
};

const resolveApiBaseUrl = () => {
  const configuredUrl = normalizeApiBaseUrl(CONFIGURED_API_BASE_URL);

  if (configuredUrl) {
    return configuredUrl;
  }

  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoClient?.hostUri ||
    Constants.manifest?.debuggerHost;

  const inferredHost = getHostFromExpoUri(hostUri);

  if (inferredHost) {
    return `http://${inferredHost}:${API_PORT}/api/v1`;
  }

  if (Platform.OS === "android") {
    return `http://10.0.2.2:${API_PORT}/api/v1`;
  }

  return `http://localhost:${API_PORT}/api/v1`;
};

const API_BASE_URL = resolveApiBaseUrl();

const SOCKET_BASE_URL = API_BASE_URL.replace(/\/api\/v1$/, "");
const LOCATION_SEND_INTERVAL_MS = 4000;
const ADDRESS_LOOKUP_TIMEOUT_MS = 7000;
const ADDRESS_SUGGESTION_LIMIT = 5;
const ANTOFAGASTA_ADDRESS_BOUNDS = {
  minLatitude: -23.82,
  maxLatitude: -23.42,
  minLongitude: -70.55,
  maxLongitude: -70.25,
};
const ANTOFAGASTA_ADDRESS_VIEWBOX = "-70.55,-23.42,-70.25,-23.82";
const ANTOFAGASTA_ADDRESS_BBOX = "-70.55,-23.82,-70.25,-23.42";
const ANTOFAGASTA_CENTER = {
  latitude: -23.650927,
  longitude: -70.397502,
};

const buildDeliveryDestinationFallback = () => ({
  destinationLatitude: null,
  destinationLongitude: null,
  destinationSector: null,
});

const toRadians = (value) => (value * Math.PI) / 180;

const calculateRouteDistanceKm = ({
  fromLatitude,
  fromLongitude,
  toLatitude,
  toLongitude,
}) => {
  if (
    typeof fromLatitude !== "number" ||
    typeof fromLongitude !== "number" ||
    typeof toLatitude !== "number" ||
    typeof toLongitude !== "number"
  ) {
    return null;
  }

  const earthRadiusKm = 6371;
  const deltaLatitude = toRadians(toLatitude - fromLatitude);
  const deltaLongitude = toRadians(toLongitude - fromLongitude);
  const lat1 = toRadians(fromLatitude);
  const lat2 = toRadians(toLatitude);
  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLongitude / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadiusKm * c;
};

const trimToLength = (value, maxLength) => {
  const text = String(value || "").trim();

  if (text.length <= maxLength) {
    return text;
  }

  return text.slice(0, maxLength - 1).trim();
};

const toCoordinateNumber = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

const isAntofagastaCoordinate = ({ latitude, longitude }) =>
  typeof latitude === "number" &&
  typeof longitude === "number" &&
  latitude >= ANTOFAGASTA_ADDRESS_BOUNDS.minLatitude &&
  latitude <= ANTOFAGASTA_ADDRESS_BOUNDS.maxLatitude &&
  longitude >= ANTOFAGASTA_ADDRESS_BOUNDS.minLongitude &&
  longitude <= ANTOFAGASTA_ADDRESS_BOUNDS.maxLongitude;

const compactUniqueTextParts = (parts) => {
  const cleanParts = [];

  for (const part of parts) {
    const cleanPart = String(part || "").trim();

    if (
      cleanPart &&
      !cleanParts.some(
        (item) => item.toLowerCase() === cleanPart.toLowerCase(),
      )
    ) {
      cleanParts.push(cleanPart);
    }
  }

  return cleanParts;
};

const buildAddressSuggestionFromPlace = (place) => {
  const latitude = toCoordinateNumber(place?.lat);
  const longitude = toCoordinateNumber(place?.lon);

  if (!isAntofagastaCoordinate({ latitude, longitude })) {
    return null;
  }

  const address = place?.address || {};
  const displayParts = String(place?.display_name || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const streetName =
    address.road ||
    address.pedestrian ||
    address.footway ||
    address.path ||
    address.neighbourhood ||
    address.suburb ||
    place?.name ||
    displayParts[0];
  const title = trimToLength(
    compactUniqueTextParts([streetName, address.house_number]).join(" ") ||
      displayParts[0] ||
      "Direccion",
    70,
  );
  const subtitle = trimToLength(
    compactUniqueTextParts([
      address.neighbourhood,
      address.suburb,
      address.city || address.town || address.municipality,
      "Antofagasta",
      "Chile",
    ]).join(", "),
    95,
  );
  const suggestionAddress = trimToLength(
    compactUniqueTextParts([title, subtitle]).join(", "),
    180,
  );

  return {
    id: String(place?.place_id || `${latitude}:${longitude}:${title}`),
    provider: "nominatim",
    title,
    subtitle,
    address: suggestionAddress,
    addressNumber: address.house_number || getAddressNumberFromQuery(title),
    latitude,
    longitude,
  };
};

const getAddressNumberFromQuery = (query) =>
  String(query || "").match(/\b\d{1,6}\b/)?.[0] || "";

const addressSuggestionMatchesQueryNumber = (suggestion, query) => {
  const queryNumber = getAddressNumberFromQuery(query);

  if (!queryNumber) {
    return true;
  }

  return [
    suggestion?.addressNumber,
    suggestion?.title,
    suggestion?.address,
    suggestion?.subtitle,
  ].some((part) =>
    new RegExp(`\\b${queryNumber}\\b`).test(String(part || "")),
  );
};

const scoreAddressSuggestion = (suggestion, query) => {
  const hasQueryNumber = Boolean(getAddressNumberFromQuery(query));
  let score = 0;

  if (suggestion?.provider === "google") score += 40;
  if (suggestion?.provider === "nominatim") score += 30;
  if (suggestion?.provider === "photon") score += 10;
  if (suggestion?.addressNumber) score += 20;

  if (hasQueryNumber) {
    score += addressSuggestionMatchesQueryNumber(suggestion, query) ? 100 : -80;
  }

  return score;
};

const buildAddressSuggestionFromPhotonFeature = (feature, query) => {
  const coordinates = feature?.geometry?.coordinates || [];
  const longitude = toCoordinateNumber(coordinates[0]);
  const latitude = toCoordinateNumber(coordinates[1]);

  if (!isAntofagastaCoordinate({ latitude, longitude })) {
    return null;
  }

  const properties = feature?.properties || {};
  const addressNumber = properties.housenumber || "";
  const title = trimToLength(
    compactUniqueTextParts([
      properties.street || properties.name,
      addressNumber,
    ]).join(" ") ||
      properties.name ||
      "Direccion",
    70,
  );
  const subtitle = trimToLength(
    compactUniqueTextParts([
      properties.district,
      properties.locality,
      properties.city,
      properties.state,
      "Antofagasta",
      "Chile",
    ]).join(", "),
    95,
  );

  return {
    id: String(properties.osm_id || `${latitude}:${longitude}:${title}`),
    provider: "photon",
    title,
    subtitle,
    addressNumber,
    address: trimToLength(
      compactUniqueTextParts([title, subtitle]).join(", "),
      180,
    ),
    latitude,
    longitude,
  };
};

const buildAddressSuggestionFromGooglePrediction = (prediction) => ({
  id: `google:${prediction.place_id}`,
  provider: "google",
  placeId: prediction.place_id,
  title:
    prediction.structured_formatting?.main_text ||
    prediction.description ||
    "Direccion",
  subtitle:
    prediction.structured_formatting?.secondary_text ||
    "Antofagasta, Chile",
  address: trimToLength(prediction.description, 180),
  addressNumber: getAddressNumberFromQuery(prediction.description),
});

const buildAddressSuggestionFromGoogleDetails = (suggestion, result) => {
  const latitude = toCoordinateNumber(result?.geometry?.location?.lat);
  const longitude = toCoordinateNumber(result?.geometry?.location?.lng);

  if (!isAntofagastaCoordinate({ latitude, longitude })) {
    return null;
  }

  const address = trimToLength(
    result?.formatted_address || suggestion.address,
    180,
  );

  return {
    ...suggestion,
    title: trimToLength(result?.name || suggestion.title, 70),
    subtitle: trimToLength(
      address.replace(result?.name || suggestion.title || "", "").trim(),
      95,
    ),
    address,
    addressNumber: getAddressNumberFromQuery(address),
    latitude,
    longitude,
  };
};

const searchGooglePlacesAddresses = async (
  query,
  limit = ADDRESS_SUGGESTION_LIMIT,
) => {
  if (!GOOGLE_MAPS_API_KEY) {
    return [];
  }

  const params = toQueryString({
    input: query,
    key: GOOGLE_MAPS_API_KEY,
    language: "es",
    components: "country:cl",
    location: `${ANTOFAGASTA_CENTER.latitude},${ANTOFAGASTA_CENTER.longitude}`,
    radius: 35000,
    strictbounds: true,
  });
  const response = await fetchWithTimeout(
    `https://maps.googleapis.com/maps/api/place/autocomplete/json?${params}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    },
    ADDRESS_LOOKUP_TIMEOUT_MS,
  );
  const data = await response.json();

  if (!response.ok || !["OK", "ZERO_RESULTS"].includes(data?.status)) {
    throw createAppError(
      data?.error_message || "No se pudieron cargar sugerencias de Google Maps.",
      "GOOGLE_ADDRESS_LOOKUP_FAILED",
    );
  }

  return (data?.predictions || [])
    .slice(0, limit)
    .map(buildAddressSuggestionFromGooglePrediction);
};

const resolveGooglePlaceSuggestion = async (suggestion) => {
  if (!GOOGLE_MAPS_API_KEY || suggestion?.provider !== "google") {
    return null;
  }

  const params = toQueryString({
    place_id: suggestion.placeId,
    key: GOOGLE_MAPS_API_KEY,
    language: "es",
    fields: "name,formatted_address,geometry",
  });
  const response = await fetchWithTimeout(
    `https://maps.googleapis.com/maps/api/place/details/json?${params}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    },
    ADDRESS_LOOKUP_TIMEOUT_MS,
  );
  const data = await response.json();

  if (!response.ok || data?.status !== "OK") {
    return null;
  }

  return buildAddressSuggestionFromGoogleDetails(suggestion, data.result);
};

const searchPhotonAddresses = async (
  query,
  limit = ADDRESS_SUGGESTION_LIMIT,
) => {
  const params = toQueryString({
    q: query,
    limit,
    lat: ANTOFAGASTA_CENTER.latitude,
    lon: ANTOFAGASTA_CENTER.longitude,
    bbox: ANTOFAGASTA_ADDRESS_BBOX,
  });
  const response = await fetchWithTimeout(
    `https://photon.komoot.io/api/?${params}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Accept-Language": "es-CL,es;q=0.9",
      },
    },
    ADDRESS_LOOKUP_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw createAppError(
      "No se pudieron cargar sugerencias de direccion.",
      "PHOTON_ADDRESS_LOOKUP_FAILED",
    );
  }

  const data = await response.json();

  return (data?.features || [])
    .map((feature) => buildAddressSuggestionFromPhotonFeature(feature, query))
    .filter(Boolean)
    .slice(0, limit);
};

const searchNominatimAddresses = async (
  query,
  limit = ADDRESS_SUGGESTION_LIMIT,
) => {
  const searchText = query.toLowerCase().includes("antofagasta")
    ? query
    : `${query}, Antofagasta, Chile`;
  const params = toQueryString({
    format: "jsonv2",
    addressdetails: 1,
    limit,
    countrycodes: "cl",
    "accept-language": "es",
    q: searchText,
    viewbox: ANTOFAGASTA_ADDRESS_VIEWBOX,
    bounded: 1,
  });
  const response = await fetchWithTimeout(
    `https://nominatim.openstreetmap.org/search?${params}`,
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        "Accept-Language": "es-CL,es;q=0.9",
      },
    },
    ADDRESS_LOOKUP_TIMEOUT_MS,
  );

  if (!response.ok) {
    throw createAppError(
      "No se pudieron cargar sugerencias de direccion.",
      "ADDRESS_LOOKUP_FAILED",
    );
  }

  const data = await response.json();

  return (Array.isArray(data) ? data : [])
    .map(buildAddressSuggestionFromPlace)
    .filter(Boolean)
    .slice(0, limit);
};

const searchAntofagastaAddresses = async (
  query,
  limit = ADDRESS_SUGGESTION_LIMIT,
) => {
  const cleanQuery = String(query || "").trim();

  if (cleanQuery.length < 3) {
    return [];
  }

  const hasQueryNumber = Boolean(getAddressNumberFromQuery(cleanQuery));
  const seen = new Set();
  const providerSearches = hasQueryNumber
    ? [
        searchGooglePlacesAddresses,
        searchNominatimAddresses,
        searchPhotonAddresses,
      ]
    : [
        searchGooglePlacesAddresses,
        searchPhotonAddresses,
        searchNominatimAddresses,
      ];
  const suggestions = [];

  for (const providerSearch of providerSearches) {
    try {
      const providerSuggestions = await providerSearch(cleanQuery, limit);

      for (const suggestion of providerSuggestions) {
        const key = `${suggestion.address || suggestion.title}|${
          suggestion.placeId || suggestion.latitude || ""
        }|${suggestion.longitude || ""}`.toLowerCase();

        if (!seen.has(key)) {
          seen.add(key);
          suggestions.push(suggestion);
        }
      }

      if (!hasQueryNumber && suggestions.length >= limit) {
        return suggestions.slice(0, limit);
      }
    } catch (_error) {
    }
  }

  return suggestions
    .sort(
      (left, right) =>
        scoreAddressSuggestion(right, cleanQuery) -
        scoreAddressSuggestion(left, cleanQuery),
    )
    .slice(0, limit);
};

const isUsableAddressSuggestion = (suggestion) =>
  suggestion &&
  isAntofagastaCoordinate({
    latitude: toCoordinateNumber(suggestion.latitude),
    longitude: toCoordinateNumber(suggestion.longitude),
  });

const buildDeliveryDestinationFromSuggestion = (suggestion) => ({
  destinationLatitude: toCoordinateNumber(suggestion.latitude),
  destinationLongitude: toCoordinateNumber(suggestion.longitude),
  destinationSector: trimToLength(
    suggestion.address || suggestion.title || "Antofagasta",
    120,
  ),
});

const resolveAddressSuggestionDestination = async (suggestion) => {
  if (isUsableAddressSuggestion(suggestion)) {
    return buildDeliveryDestinationFromSuggestion(suggestion);
  }

  if (suggestion?.provider === "google") {
    const resolvedSuggestion = await resolveGooglePlaceSuggestion(suggestion);

    if (isUsableAddressSuggestion(resolvedSuggestion)) {
      return buildDeliveryDestinationFromSuggestion(resolvedSuggestion);
    }
  }

  return null;
};

const fetchStreetRoute = async ({
  driverLatitude,
  driverLongitude,
  destinationLatitude,
  destinationLongitude,
}) => {
  if (
    typeof driverLatitude !== "number" ||
    typeof driverLongitude !== "number" ||
    typeof destinationLatitude !== "number" ||
    typeof destinationLongitude !== "number"
  ) {
    return [];
  }

  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${driverLongitude},${driverLatitude};${destinationLongitude},${destinationLatitude}` +
    `?overview=full&geometries=geojson`;

  const response = await fetch(url);
  const data = await response.json();

  const coordinates = data?.routes?.[0]?.geometry?.coordinates || [];

  return coordinates.map(([longitude, latitude]) => ({
    latitude,
    longitude,
  }));
};

const geocodeDeliveryAddress = async (
  deliveryAddress,
  selectedAddressSuggestion = null,
) => {
  const cleanAddress = String(deliveryAddress || "").trim();

  if (!cleanAddress) {
    return buildDeliveryDestinationFallback();
  }

  const selectedAddress = String(selectedAddressSuggestion?.address || "").trim();

  if (
    selectedAddressSuggestion &&
    selectedAddress === cleanAddress &&
    addressSuggestionMatchesQueryNumber(selectedAddressSuggestion, cleanAddress)
  ) {
    const selectedDestination = await resolveAddressSuggestionDestination(
      selectedAddressSuggestion,
    );

    if (selectedDestination) {
      return selectedDestination;
    }
  }

  try {
    const suggestions = await searchAntofagastaAddresses(cleanAddress, 5);
    const hasCleanAddressNumber = Boolean(getAddressNumberFromQuery(cleanAddress));
    const firstSuggestion =
      suggestions.find((suggestion) =>
        addressSuggestionMatchesQueryNumber(suggestion, cleanAddress),
      ) ||
      (hasCleanAddressNumber ? null : suggestions[0]);

    if (firstSuggestion) {
      const firstDestination =
        await resolveAddressSuggestionDestination(firstSuggestion);

      if (firstDestination) {
        return firstDestination;
      }
    }
  } catch (_error) {
  }

  const normalizedAddress = cleanAddress.toLowerCase().includes("antofagasta")
    ? cleanAddress
    : `${cleanAddress}, Antofagasta, Chile`;

  if (Platform.OS === "android") {
    try {
      const permissionResult = await Location.getForegroundPermissionsAsync();

      if (permissionResult.status !== "granted") {
        const requestResult = await Location.requestForegroundPermissionsAsync();

        if (requestResult.status !== "granted") {
          throw createAppError(
            "Selecciona una direccion sugerida de Antofagasta para calcular la ruta.",
            "ADDRESS_GEOCODING_FAILED",
          );
        }
      }
    } catch (_error) {
      throw createAppError(
        "Selecciona una direccion sugerida de Antofagasta para calcular la ruta.",
        "ADDRESS_GEOCODING_FAILED",
      );
    }
  }

  try {
    const results = await Location.geocodeAsync(normalizedAddress);

    if (!results || results.length === 0) {
      throw createAppError(
        "No se pudo encontrar la direccion ingresada. Escribe una direccion mas completa, por ejemplo: Porvenir 7335, Antofagasta.",
        "ADDRESS_GEOCODING_FAILED",
      );
    }

    const firstResult = results[0];

    return {
      destinationLatitude: firstResult.latitude,
      destinationLongitude: firstResult.longitude,
      destinationSector: trimToLength(normalizedAddress, 120),
    };
  } catch (error) {
    if (error?.code === "ADDRESS_GEOCODING_FAILED") {
      throw error;
    }

    throw createAppError(
      "No se pudo encontrar la direccion en Antofagasta. Prueba con calle y numero, por ejemplo: Las Americas 1833.",
      "ADDRESS_GEOCODING_FAILED",
    );
  }
};

const MESSAGE_REPLACEMENTS = [
  [/\u00c3\u0192\u00c2\u00a1/g, "a"],
  [/\u00c3\u0192\u00c2\u00a9/g, "e"],
  [/\u00c3\u0192\u00c2\u00ad/g, "i"],
  [/\u00c3\u0192\u00c2\u00b3/g, "o"],
  [/\u00c3\u0192\u00c2\u00ba/g, "u"],
  [/\u00c3\u0192\u00c2\u00b1/g, "n"],
  [/\u00c3\u00a1/g, "a"],
  [/\u00c3\u00a9/g, "e"],
  [/\u00c3\u00ad/g, "i"],
  [/\u00c3\u00b3/g, "o"],
  [/\u00c3\u00ba/g, "u"],
  [/\u00c3\u00b1/g, "n"],
  [/\u00c2\u00bf|\u00bf/g, ""],
  [/\u00c2\u00a1|\u00a1/g, ""],
];

const cleanDisplayMessage = (message, fallback = "Ocurrio un error.") => {
  let text = String(message || fallback);

  for (const [pattern, replacement] of MESSAGE_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  text = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x09\x0a\x0d\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return text || fallback;
};

const createAppError = (message, code) => {
  const error = new Error(cleanDisplayMessage(message));

  if (code) {
    error.code = code;
  }

  return error;
};

const fetchWithTimeout = async (url, options, timeoutMs = API_TIMEOUT_MS) => {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;

  let timeoutId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      if (controller) {
        controller.abort();
      }

      const timeoutError = new Error("REQUEST_TIMEOUT");
      timeoutError.code = "REQUEST_TIMEOUT";
      reject(timeoutError);
    }, timeoutMs);
  });

  try {
    return await Promise.race([
      fetch(
        url,
        controller ? { ...options, signal: controller.signal } : options,
      ),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }
};

const callApi = async ({ endpoint, method = "POST", body, token }) => {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response = null;

  try {
    response = await fetchWithTimeout(`${API_BASE_URL}${endpoint}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (error) {
    if (
      error?.code === "REQUEST_TIMEOUT" ||
      error?.message === "REQUEST_TIMEOUT" ||
      error?.name === "AbortError"
    ) {
      throw createAppError(
        `El servidor no respondio en ${
          API_TIMEOUT_MS / 1000
        }s. Verifica que la API este iniciada en ${API_BASE_URL} y que el telefono este en la misma red.`,
        "NETWORK_TIMEOUT",
      );
    }

    throw createAppError(
      `No se pudo conectar con la API en ${API_BASE_URL}.`,
      "NETWORK_ERROR",
    );
  }

  let payload = null;

  try {
    payload = await response.json();
  } catch (_error) {
    payload = null;
  }

  if (!response.ok) {
    const code = payload?.error?.code || "UNKNOWN_ERROR";
    const message = payload?.error?.message || "Error de conexion con API.";
    throw createAppError(message, code);
  }

  return payload?.data || payload;
};

const toQueryString = (params) =>
  Object.entries(params)
    .filter(
      ([, value]) => value !== null && value !== undefined && value !== "",
    )
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    )
    .join("&");

const formatPrice = (amount, currency = "CLP") => {
  try {
    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch (_error) {
    return `$${amount}`;
  }
};

const PAYMENT_METHOD_OPTIONS = [
  { value: "TARJETA", label: "Tarjeta" },
  { value: "EFECTIVO", label: "Efectivo" },
  { value: "TRANSFERENCIA", label: "Transferencia" },
];

const ORDER_STATUS_LABELS = {
  PENDIENTE: "Pendiente",
  RECIBIDO: "Pedido recibido",
  EN_PREPARACION: "Pedido en preparacion",
  DESPACHADO: "Pedido despachado",
  EN_CAMINO: "En camino",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

const DELIVERY_ROUTE_POINTS = [
  {
    label: "Centro",
    sector: "Centro",
    latitude: "-23.650900",
    longitude: "-70.397500",
  },
  {
    label: "Av. Brasil",
    sector: "Av. Brasil",
    latitude: "-23.657400",
    longitude: "-70.404200",
  },
  {
    label: "Destino",
    sector: "Sector destino",
    latitude: "-23.664200",
    longitude: "-70.409900",
  },
];

const getOrderStatusText = (status, fallback) =>
  fallback || ORDER_STATUS_LABELS[status] || status || "Sin estado";

const formatDateTime = (dateValue) => {
  if (!dateValue) return "-";

  try {
    return new Intl.DateTimeFormat("es-CL", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(dateValue));
  } catch (_error) {
    return String(dateValue);
  }
};

const getProductStock = (product) =>
  Number(product?.availability?.stock ?? product?.stock ?? 0);

const isProductAvailable = (product) =>
  Boolean(product?.availability?.inStock ?? getProductStock(product) > 0);

const normalizeCartProduct = (product) => ({
  id: product?.id,
  name: product?.name || product?.text || "Producto",
  imageUrl: product?.imageUrl || "",
  priceAmount: Number(product?.price?.amount ?? product?.price ?? 0),
  currency: product?.price?.currency || product?.currency || "CLP",
  stock: getProductStock(product),
  shortDescription: product?.shortDescription || "",
  categoryName: product?.category?.name || "",
  vendorName: product?.vendor?.name || "",
});

const getCartItemCount = (items) =>
  items.reduce((total, item) => total + item.quantity, 0);

const getPasswordPolicy = (password = "") => ({
  length: password.length >= 8 && password.length <= 15,
  lowercase: /[a-z]/.test(password),
  uppercase: /[A-Z]/.test(password),
  number: /\d/.test(password),
  symbol: /[^A-Za-z\d]/.test(password),
});

const isPasswordPolicyValid = (policy) =>
  Object.values(policy).every(Boolean);

const TextField = ({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  allowToggleVisibility = false,
  keyboardType = "default",
}) => {
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const isSecure = secureTextEntry && !isPasswordVisible;

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.inputControl}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#6f8798"
          secureTextEntry={isSecure}
          keyboardType={keyboardType}
          autoCapitalize="none"
        />
        {secureTextEntry && allowToggleVisibility ? (
          <Pressable
            style={styles.inputToggleButton}
            onPress={() => setIsPasswordVisible((prev) => !prev)}
          >
            <MaterialCommunityIcons
              name={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
              size={22}
              color="#9fe3d8"
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

const MultilineTextField = ({
  label,
  value,
  onChangeText,
  placeholder,
  minHeight = 110,
}) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput
      style={[styles.inputControl, styles.textAreaControl, { minHeight }]}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#6f8798"
      multiline
      textAlignVertical="top"
    />
  </View>
);

const AddressAutocompleteField = ({
  label,
  value,
  onChangeText,
  selectedSuggestion,
  onSelectSuggestion,
  placeholder = "Calle, numero o lugar",
}) => {
  const [suggestions, setSuggestions] = useState([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupMessage, setLookupMessage] = useState("");
  const selectedAddressMatches =
    selectedSuggestion?.address === String(value || "").trim();

  useEffect(() => {
    const query = String(value || "").trim();

    if (selectedAddressMatches || query.length < 3) {
      setSuggestions([]);
      setLookupLoading(false);
      setLookupMessage("");
      return undefined;
    }

    let cancelled = false;
    const timeoutId = setTimeout(async () => {
      setLookupLoading(true);
      setLookupMessage("");

      try {
        const addressSuggestions = await searchAntofagastaAddresses(query);

        if (!cancelled) {
          setSuggestions(addressSuggestions);
          setLookupMessage(
            addressSuggestions.length === 0
              ? "Sin coincidencias en Antofagasta."
              : "",
          );
        }
      } catch (_error) {
        if (!cancelled) {
          setSuggestions([]);
          setLookupMessage("No se pudieron cargar sugerencias.");
        }
      } finally {
        if (!cancelled) {
          setLookupLoading(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [value, selectedAddressMatches]);

  const handleTextChange = (text) => {
    onChangeText(text);

    if (
      selectedSuggestion &&
      selectedSuggestion.address !== String(text || "").trim()
    ) {
      onSelectSuggestion(null);
    }
  };

  const handleSelectSuggestion = (suggestion) => {
    onChangeText(suggestion.address);
    onSelectSuggestion(suggestion);
    setSuggestions([]);
    setLookupMessage("");
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputRow,
          selectedAddressMatches && styles.addressInputResolved,
          suggestions.length > 0 && styles.addressInputWithSuggestions,
        ]}
      >
        <MaterialCommunityIcons
          name="map-marker-outline"
          size={22}
          color={selectedAddressMatches ? "#9fe3d8" : "#6f8798"}
          style={styles.addressInputIcon}
        />
        <TextInput
          style={styles.inputControl}
          value={value}
          onChangeText={handleTextChange}
          placeholder={placeholder}
          placeholderTextColor="#6f8798"
          autoCapitalize="words"
          returnKeyType="search"
        />
        <View style={styles.addressInputStatus}>
          {lookupLoading ? (
            <ActivityIndicator color="#9fe3d8" size="small" />
          ) : selectedAddressMatches ? (
            <MaterialCommunityIcons
              name="check-circle"
              size={21}
              color="#9fe3d8"
            />
          ) : null}
        </View>
      </View>

      {suggestions.length > 0 ? (
        <View style={styles.addressSuggestionsBox}>
          {suggestions.map((suggestion) => (
            <Pressable
              key={suggestion.id}
              style={styles.addressSuggestionRow}
              onPress={() => handleSelectSuggestion(suggestion)}
            >
              <MaterialCommunityIcons
                name="map-marker"
                size={20}
                color="#9fe3d8"
              />
              <View style={styles.addressSuggestionContent}>
                <Text style={styles.addressSuggestionTitle}>
                  {suggestion.title}
                </Text>
                <Text style={styles.addressSuggestionSubtitle}>
                  {suggestion.subtitle}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {lookupMessage ? (
        <Text style={styles.addressLookupMessage}>{lookupMessage}</Text>
      ) : null}
    </View>
  );
};

const OptionButton = ({ label, active, onPress }) => (
  <Pressable
    style={[styles.optionButton, active && styles.optionButtonActive]}
    onPress={onPress}
  >
    <Text
      style={[styles.optionButtonText, active && styles.optionButtonTextActive]}
    >
      {label}
    </Text>
  </Pressable>
);

const UserSelector = ({ value, onSelect, label = "Usuario" }) => {
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        style={styles.selector}
        onPress={() => setOpen((prev) => !prev)}
      >
        <Text style={styles.selectorText}>{value}</Text>
        <Text style={styles.selectorHint}>Tocar para elegir</Text>
      </Pressable>

      {open ? (
        <View style={styles.optionRow}>
          <OptionButton
            label="CLIENTE"
            active={value === "CLIENTE"}
            onPress={() => {
              onSelect("CLIENTE");
              setOpen(false);
            }}
          />
          <OptionButton
            label="REPARTIDOR"
            active={value === "REPARTIDOR"}
            onPress={() => {
              onSelect("REPARTIDOR");
              setOpen(false);
            }}
          />
          <OptionButton
            label="VENDEDOR"
            active={value === "VENDEDOR"}
            onPress={() => {
              onSelect("VENDEDOR");
              setOpen(false);
            }}
          />
        </View>
      ) : null}
    </View>
  );
};

const AuthHeader = ({ title, onBack }) => (
  <View style={styles.authHeader}>
    <Pressable onPress={onBack} style={styles.backIconButton} hitSlop={10}>
      <MaterialCommunityIcons name="arrow-left" size={28} color="#f9fbfd" />
    </Pressable>

    <Text style={styles.authHeaderTitle}>{title}</Text>
    <View style={styles.backIconSpacer} />
  </View>
);

const HomeScreen = ({ onGoLogin, onGoRegister }) => {
  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(28)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, {
        toValue: 1,
        duration: 800,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(slideUp, {
        toValue: 0,
        duration: 850,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeIn, slideUp]);

  return (
    <Animated.View
      style={[
        styles.content,
        {
          opacity: fadeIn,
          transform: [{ translateY: slideUp }],
        },
      ]}
    >
      <Text style={styles.brand}>RepDeli</Text>
      <Text style={styles.title}>Bienvenido a RepDeli</Text>
      <Text style={styles.subtitle}>
        Tu delivery rapido y confiable, en un solo lugar.
      </Text>

      <View style={styles.heroCard}>
        <Image
          source={require("./assets/brand/repdeli-logo-cropped.png")}
          style={styles.heroLogo}
          resizeMode="contain"
        />
      </View>

      <Pressable style={styles.primaryButton} onPress={onGoLogin}>
        <Text style={styles.primaryButtonText}>Iniciar sesion</Text>
      </Pressable>

      <Pressable style={styles.secondaryButton} onPress={onGoRegister}>
        <Text style={styles.secondaryButtonText}>Registrarse</Text>
      </Pressable>
    </Animated.View>
  );
};

const RegisterScreen = ({ onBack, onRegistered }) => {
  const [name, setName] = useState("Jean");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [userType, setUserType] = useState("CLIENTE");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const canSubmit = useMemo(
    () =>
      Boolean(
        email.trim() && password.trim() && confirmPassword.trim() && !saving,
      ),
    [confirmPassword, email, password, saving],
  );

  const onSubmit = async () => {
    if (!canSubmit) return;

    setSaving(true);

    try {
      const data = await callApi({
        endpoint: "/auth/register/email",
        body: {
          name,
          email,
          phone: phone.trim() ? phone.trim() : null,
          role: userType,
          password,
          confirmPassword,
          acceptTerms: true,
          termsVersion: "v1",
        },
      });

      const devToken = data?.debug?.verificationToken;

      if (devToken) {
        await callApi({
          endpoint: "/auth/register/verify-email",
          body: { token: devToken },
        });
      }

      Alert.alert(
        "Registro completo",
        "Cuenta creada correctamente. Ya puedes iniciar sesion.",
      );
      onRegistered(email);
    } catch (error) {
      Alert.alert(
        "Error en registro",
        cleanDisplayMessage(error.message, "No se pudo completar el registro."),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <AuthHeader title="Crear cuenta" onBack={onBack} />
      <Text style={styles.formSubtitle}>
        Completa tus datos para registrarte en RepDeli.
      </Text>
      <Text style={styles.requiredHint}>* Campos obligatorios</Text>

      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        placeholder="Tu nombre"
      />
      <TextField
        label="Correo *"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />
      <TextField
        label="Telefono"
        value={phone}
        onChangeText={setPhone}
        placeholder="+569..."
        keyboardType="phone-pad"
      />
      <UserSelector label="Usuario" value={userType} onSelect={setUserType} />
      <TextField
        label="Contrasena *"
        value={password}
        onChangeText={setPassword}
        placeholder="********"
        secureTextEntry
        allowToggleVisibility
      />
      <TextField
        label="Confirmar contrasena *"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="********"
        secureTextEntry
        allowToggleVisibility
      />

      <Pressable
        onPress={onSubmit}
        disabled={!canSubmit}
        style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Registrar</Text>
        )}
      </Pressable>
    </ScrollView>
  );
};

const LoginScreen = ({ onBack, onLoggedIn, initialEmail = "" }) => {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [recoveringPassword, setRecoveringPassword] = useState(false);
  const busy = loading || recoveringPassword;

  const canSubmit = useMemo(
    () => Boolean(email.trim() && password.trim() && !busy),
    [busy, email, password],
  );

  const onSubmit = async () => {
    if (!canSubmit) return;

    setLoading(true);

    try {
      const data = await callApi({
        endpoint: "/auth/login",
        body: { email, password },
      });

      onLoggedIn({
        accessToken: data.accessToken,
        user: data.user,
      });
    } catch (error) {
      const loginErrorMessage =
        error?.code === "INVALID_CREDENTIALS"
          ? "Fallo el acceso. Verifica nuevamente el correo y la contrasena e intenta de nuevo."
          : cleanDisplayMessage(error.message, "No se pudo iniciar sesion.");

      Alert.alert("Error al iniciar sesion", loginErrorMessage);
    } finally {
      setLoading(false);
    }
  };

  const onRecoverPassword = async () => {
    const cleanEmail = email.trim();

    if (!cleanEmail) {
      Alert.alert(
        "Correo requerido",
        "Ingresa tu correo para enviar una contrasena temporal.",
      );
      return;
    }

    setRecoveringPassword(true);

    try {
      const data = await callApi({
        endpoint: "/auth/recover-password",
        body: { email: cleanEmail },
      });

      Alert.alert(
        "Revisa tu correo",
        data?.message ||
          "Si el correo existe, enviaremos una contrasena temporal a esa cuenta.",
      );
    } catch (error) {
      Alert.alert(
        "Recuperar contrasena",
        cleanDisplayMessage(
          error.message,
          "No se pudo solicitar la recuperacion de contrasena.",
        ),
      );
    } finally {
      setRecoveringPassword(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <AuthHeader title="Iniciar sesion" onBack={onBack} />
      <Text style={styles.formSubtitle}>Ingresa con tu cuenta de RepDeli.</Text>

      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />
      <TextField
        label="Contrasena"
        value={password}
        onChangeText={setPassword}
        placeholder="********"
        secureTextEntry
        allowToggleVisibility
      />

      <Pressable
        onPress={onSubmit}
        disabled={!canSubmit}
        style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
      >
        {loading ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Entrar</Text>
        )}
      </Pressable>
      <Pressable
        onPress={onRecoverPassword}
        disabled={busy}
        style={[
          styles.linkButton,
          styles.recoverPasswordButton,
          busy && styles.buttonDisabled,
        ]}
      >
        {recoveringPassword ? (
          <ActivityIndicator color="#9fe3d8" />
        ) : (
          <Text style={styles.linkText}>Recuperar contrasena</Text>
        )}
      </Pressable>
    </ScrollView>
  );
};

const PasswordRule = ({ valid, children }) => (
  <View style={styles.passwordRuleRow}>
    <MaterialCommunityIcons
      name={valid ? "check" : "close"}
      size={15}
      color={valid ? "#00d9d9" : "#6f8798"}
    />
    <Text
      style={[
        styles.passwordRuleText,
        valid ? styles.passwordRuleTextOk : styles.passwordRuleTextPending,
      ]}
    >
      {children}
    </Text>
  </View>
);

const ForcePasswordChangeScreen = ({ session, onPasswordChanged }) => {
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const passwordPolicy = useMemo(
    () => getPasswordPolicy(newPassword),
    [newPassword],
  );
  const policyIsValid = isPasswordPolicyValid(passwordPolicy);
  const passwordScore = Object.values(passwordPolicy).filter(Boolean).length;
  const passwordsMatch =
    newPassword.length > 0 && confirmPassword.length > 0 &&
    newPassword === confirmPassword;
  const passwordIsDifferent =
    temporaryPassword.length > 0 && newPassword.length > 0 &&
    temporaryPassword !== newPassword;
  const canSubmit = Boolean(
    temporaryPassword.trim() &&
      newPassword.trim() &&
      confirmPassword.trim() &&
      policyIsValid &&
      passwordsMatch &&
      passwordIsDifferent &&
      !saving,
  );

  const onSubmit = async () => {
    if (!temporaryPassword.trim()) {
      Alert.alert("Contrasena temporal", "Ingresa la contrasena temporal.");
      return;
    }

    if (!policyIsValid) {
      Alert.alert(
        "Nueva contrasena",
        "Debe tener entre 8 y 15 caracteres, con minuscula, mayuscula, numero y simbolo.",
      );
      return;
    }

    if (!passwordsMatch) {
      Alert.alert(
        "Confirmar contrasena",
        "La confirmacion no coincide con la nueva contrasena.",
      );
      return;
    }

    if (!passwordIsDifferent) {
      Alert.alert(
        "Nueva contrasena",
        "La nueva contrasena debe ser diferente a la temporal.",
      );
      return;
    }

    setSaving(true);

    try {
      const data = await callApi({
        endpoint: "/auth/change-password",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          email: session?.user?.email,
          currentPassword: temporaryPassword,
          newPassword,
        },
      });

      onPasswordChanged({
        ...session,
        user: {
          ...session?.user,
          ...(data?.user || {}),
          mustChangePassword: false,
        },
      });
    } catch (error) {
      Alert.alert(
        "No se pudo actualizar",
        cleanDisplayMessage(
          error.message,
          "No se pudo cambiar la contrasena. Revisa los datos e intenta nuevamente.",
        ),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.forcePasswordContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.forcePasswordPanel}>
        <View style={styles.forcePasswordTitleRow}>
          <MaterialCommunityIcons name="lock-outline" size={18} color="#00d9d9" />
          <Text style={styles.forcePasswordTitle}>
            Actualiza tu contrasena
          </Text>
        </View>
        <Text style={styles.forcePasswordSubtitle}>
          Por seguridad, debes reemplazar tu contrasena temporal antes de
          continuar.
        </Text>

        <TextField
          label="Contrasena temporal"
          value={temporaryPassword}
          onChangeText={setTemporaryPassword}
          placeholder="********"
          secureTextEntry
          allowToggleVisibility
        />

        <TextField
          label="Nueva contrasena"
          value={newPassword}
          onChangeText={setNewPassword}
          placeholder="********"
          secureTextEntry
          allowToggleVisibility
        />

        <View style={styles.passwordStrengthBar}>
          {[0, 1, 2, 3, 4].map((item) => (
            <View
              key={item}
              style={[
                styles.passwordStrengthSegment,
                passwordScore > item && styles.passwordStrengthSegmentOk,
              ]}
            />
          ))}
        </View>

        <TextField
          label="Confirmar nueva contrasena"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="********"
          secureTextEntry
          allowToggleVisibility
        />

        <View style={styles.passwordRulesBox}>
          <PasswordRule valid={passwordPolicy.length}>
            Entre 8 y 15 caracteres
          </PasswordRule>
          <PasswordRule valid={passwordPolicy.lowercase}>
            Al menos 1 minuscula
          </PasswordRule>
          <PasswordRule valid={passwordPolicy.uppercase}>
            Al menos 1 mayuscula
          </PasswordRule>
          <PasswordRule valid={passwordPolicy.number}>
            Al menos 1 numero
          </PasswordRule>
          <PasswordRule valid={passwordPolicy.symbol}>
            Al menos 1 simbolo
          </PasswordRule>
          <PasswordRule valid={passwordsMatch}>
            Las contrasenas coinciden
          </PasswordRule>
          <PasswordRule valid={passwordIsDifferent}>
            Diferente a la temporal
          </PasswordRule>
        </View>

        <Pressable
          onPress={onSubmit}
          disabled={!canSubmit}
          style={[
            styles.primaryButton,
            styles.forcePasswordSaveButton,
            !canSubmit && styles.buttonDisabled,
          ]}
        >
          {saving ? (
            <ActivityIndicator color="#0b1f29" />
          ) : (
            <Text style={styles.primaryButtonText}>Guardar y continuar</Text>
          )}
        </Pressable>

        <Text style={styles.forcePasswordFooter}>
          No podras cerrar esta pantalla sin completar el cambio
        </Text>
      </View>
    </ScrollView>
  );
};
const ProfileStatCard = ({ value, label }) => (
  <View style={styles.profileStatCard}>
    <Text style={styles.profileStatValue}>{value}</Text>
    <Text style={styles.profileStatLabel}>{label}</Text>
  </View>
);

const ProfileQuickAction = ({ icon, label, onPress }) => (
  <Pressable style={styles.profileQuickAction} onPress={onPress}>
    <MaterialCommunityIcons name={icon} size={22} color="#00d9d9" />
    <Text style={styles.profileQuickActionText}>{label}</Text>
  </Pressable>
);

const ProfileSectionTitle = ({ children }) => (
  <Text style={styles.profileSectionTitle}>{children}</Text>
);

const ProfileMenuItem = ({
  icon,
  label,
  iconColor = "#00d9d9",
  onPress,
  badge,
}) => (
  <Pressable style={styles.profileMenuItem} onPress={onPress}>
    <View style={styles.profileMenuLeft}>
      <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
      <Text style={styles.profileMenuLabel}>{label}</Text>
    </View>
    {badge ? (
      <View style={styles.profileMenuBadge}>
        <Text style={styles.profileMenuBadgeText}>{badge}</Text>
      </View>
    ) : (
      <MaterialCommunityIcons name="chevron-right" size={20} color="#b0b8c1" />
    )}
  </Pressable>
);

const ToggleSwitch = ({ value, onValueChange }) => (
  <Pressable
    style={[styles.toggleTrack, value && styles.toggleTrackOn]}
    onPress={() => onValueChange(!value)}
  >
    <View style={[styles.toggleThumb, value && styles.toggleThumbOn]} />
  </Pressable>
);

const PreferenceChoice = ({ icon, label, active, onPress }) => (
  <Pressable
    style={[styles.preferenceChoice, active && styles.preferenceChoiceActive]}
    onPress={onPress}
  >
    {icon ? (
      <MaterialCommunityIcons
        name={icon}
        size={20}
        color={active ? "#0a1929" : "#ffffff"}
      />
    ) : null}
    <Text
      style={[
        styles.preferenceChoiceText,
        active && styles.preferenceChoiceTextActive,
      ]}
    >
      {label}
    </Text>
  </Pressable>
);

const PreferenceRow = ({
  icon,
  iconColor,
  title,
  description,
  value,
  onValueChange,
}) => (
  <View style={styles.preferenceRow}>
    <View
      style={[styles.preferenceIconBox, { backgroundColor: `${iconColor}26` }]}
    >
      <MaterialCommunityIcons name={icon} size={20} color={iconColor} />
    </View>
    <View style={styles.preferenceRowCopy}>
      <Text style={styles.preferenceRowTitle}>{title}</Text>
      <Text style={styles.preferenceRowDescription}>{description}</Text>
    </View>
    <ToggleSwitch value={value} onValueChange={onValueChange} />
  </View>
);

const DashboardScreen = ({
  session,
  onLogout,
  onGoChangePassword,
  onGoProfile,
  onGoPreferences,
  onGoNotifications,
  onGoCatalog,
  onGoFavorites,
  onGoOrders,
  onGoCart,
  onGoVendorProducts,
  cartCount,
}) => (
  <ScrollView
    contentContainerStyle={[
      styles.profileContainer,
      styles.scrollContentSafeBottom,
    ]}
  >
    <View style={styles.profileHero}>
      <View style={styles.profileHeroGlow} />
      <Pressable
        style={styles.profileSettingsButton}
        onPress={onGoPreferences}
        hitSlop={10}
      >
        <MaterialCommunityIcons name="cog-outline" size={21} color="#00d9d9" />
      </Pressable>

      <View style={styles.profileAvatarOuter}>
        {session?.user?.photoUrl ? (
          <Image
            source={{ uri: session.user.photoUrl }}
            style={styles.profileAvatarImage}
          />
        ) : (
          <View style={styles.profileAvatarFallback}>
            <MaterialCommunityIcons name="account" size={58} color="#e7f7f4" />
          </View>
        )}
      </View>

      <Text style={styles.profileName}>
        {session?.user?.name || "Jean Garnica"}
      </Text>
      <Text style={styles.profileEmail}>
        {session?.user?.email || "jean.garnica@alumnos.ucn.cl"}
      </Text>
      <View style={styles.profileActiveBadge}>
        <MaterialCommunityIcons name="check" size={13} color="#0a1929" />
        <Text style={styles.profileActiveBadgeText}>Sesion activa</Text>
      </View>
    </View>

    <View style={styles.profileStatsGrid}>
      <ProfileStatCard value="3" label="Pedidos" />
      <ProfileStatCard value="8" label="Favoritos" />
      <ProfileStatCard
        value={session?.user?.role === "VENDEDOR" ? "1" : "0"}
        label={session?.user?.role === "VENDEDOR" ? "Comercio" : "Direcciones"}
      />
    </View>

    <View style={styles.profileDivider} />

    <View style={styles.profileQuickGrid}>
      <ProfileQuickAction
        icon="view-grid-outline"
        label="Catalogo"
        onPress={onGoCatalog}
      />
      {session?.user?.role !== "VENDEDOR" ? (
        <ProfileQuickAction
          icon="cube-outline"
          label="Mis pedidos"
          onPress={onGoOrders}
        />
      ) : null}
      {session?.user?.role !== "VENDEDOR" ? (
        <ProfileQuickAction
          icon="cart-outline"
          label={`Carrito${cartCount ? ` (${cartCount})` : ""}`}
          onPress={onGoCart}
        />
      ) : null}
      <ProfileQuickAction
        icon="heart-outline"
        label="Favoritos"
        onPress={onGoFavorites}
      />
      {session?.user?.role === "VENDEDOR" ? (
        <ProfileQuickAction
          icon="storefront-outline"
          label="Mi comercio"
          onPress={onGoVendorProducts}
        />
      ) : null}
    </View>

    <View style={styles.profileDivider} />

    <ProfileSectionTitle>Cuenta</ProfileSectionTitle>
    <ProfileMenuItem
      icon="account-edit-outline"
      label="Editar perfil"
      onPress={onGoProfile}
    />
    <ProfileMenuItem
      icon="map-marker-outline"
      label={
        session?.user?.role === "VENDEDOR"
          ? "Direccion del comercio"
          : "Direcciones"
      }
      onPress={() => {
        if (session?.user?.role === "VENDEDOR") {
          onGoVendorProducts();
          return;
        }

        Alert.alert(
          "Direcciones",
          "Las direcciones se ingresan al confirmar una compra. La libreta de direcciones guardadas aun no esta activa.",
        );
      }}
    />

    <ProfileSectionTitle>Seguridad</ProfileSectionTitle>
    <ProfileMenuItem
      icon="lock-outline"
      label="Cambiar contrasena"
      onPress={onGoChangePassword}
    />

    <ProfileSectionTitle>Preferencias</ProfileSectionTitle>
    <ProfileMenuItem
      icon="cog-outline"
      label="Configurar preferencias"
      onPress={onGoPreferences}
    />
    <ProfileMenuItem
      icon="bell-outline"
      label="Notificaciones"
      onPress={onGoNotifications}
    />

    <Pressable style={styles.profileLogoutButton} onPress={onLogout}>
      <Text style={styles.profileLogoutText}>Cerrar sesion</Text>
    </Pressable>
  </ScrollView>
);

const FilterPill = ({ label, active, onPress }) => (
  <Pressable
    onPress={onPress}
    style={[styles.filterPill, active && styles.filterPillActive]}
  >
    <Text
      style={[styles.filterPillText, active && styles.filterPillTextActive]}
    >
      {label}
    </Text>
  </Pressable>
);

const FormSelectField = ({
  label,
  selectedLabel,
  open,
  onToggle,
  options,
  selectedValue,
  onSelect,
  allLabel,
}) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Pressable style={styles.selector} onPress={onToggle}>
      <Text style={styles.selectorText}>{selectedLabel}</Text>
      <Text style={styles.selectorHint}>{open ? "Cerrar" : "Seleccionar"}</Text>
    </Pressable>

    {open ? (
      <View style={styles.selectOptionsCard}>
        <Pressable
          style={[
            styles.selectOptionItem,
            selectedValue === "" && styles.selectOptionItemActive,
          ]}
          onPress={() => onSelect("")}
        >
          <Text
            style={[
              styles.selectOptionText,
              selectedValue === "" && styles.selectOptionTextActive,
            ]}
          >
            {allLabel}
          </Text>
        </Pressable>

        {options.map((option) => (
          <Pressable
            key={option.id}
            style={[
              styles.selectOptionItem,
              selectedValue === option.slug && styles.selectOptionItemActive,
            ]}
            onPress={() => onSelect(option.slug)}
          >
            <Text
              style={[
                styles.selectOptionText,
                selectedValue === option.slug && styles.selectOptionTextActive,
              ]}
            >
              {option.name}
            </Text>
          </Pressable>
        ))}
      </View>
    ) : null}
  </View>
);

const CompactFilterOption = ({ label, active, onPress }) => (
  <Pressable
    style={[styles.compactFilterOption, active && styles.compactFilterActive]}
    onPress={onPress}
  >
    <Text
      style={[
        styles.compactFilterOptionText,
        active && styles.compactFilterActiveText,
      ]}
      numberOfLines={2}
    >
      {label}
    </Text>
  </Pressable>
);

const CompactFilterGroup = ({
  title,
  options,
  selectedValue,
  onSelect,
  allLabel,
}) => (
  <View style={styles.compactFilterGroup}>
    <Text style={styles.compactFilterGroupTitle}>{title}</Text>
    <ScrollView
      nestedScrollEnabled
      style={styles.compactFilterOptionsList}
      showsVerticalScrollIndicator={false}
    >
      <CompactFilterOption
        label={allLabel}
        active={selectedValue === ""}
        onPress={() => onSelect("")}
      />
      {options.map((option) => (
        <CompactFilterOption
          key={option.id}
          label={option.name}
          active={selectedValue === option.slug}
          onPress={() => onSelect(option.slug)}
        />
      ))}
    </ScrollView>
  </View>
);

const CartShortcut = ({ count, onPress }) => (
  <Pressable style={styles.cartShortcut} onPress={onPress}>
    <MaterialCommunityIcons name="cart-outline" size={22} color="#90fff9" />
    <Text style={styles.cartShortcutText}>Carrito</Text>
    <View style={styles.cartBadge}>
      <Text style={styles.cartBadgeText}>{count}</Text>
    </View>
  </Pressable>
);

const HeaderBackShortcut = ({ onPress }) => (
  <Pressable
    style={styles.headerBackShortcut}
    onPress={onPress}
    hitSlop={8}
    accessibilityLabel="Volver"
  >
    <MaterialCommunityIcons name="arrow-left" size={25} color="#90fff9" />
  </Pressable>
);

const CatalogProductCard = ({
  product,
  onPress,
  onAddToCart,
  onToggleFavorite,
  isFavorite = false,
  cartQuantity = 0,
}) => {
  const canAdd = isProductAvailable(product);

  return (
    <View style={styles.catalogCard}>
      {onToggleFavorite ? (
        <Pressable
          style={styles.favoriteButton}
          onPress={() => onToggleFavorite(product)}
        >
          <MaterialCommunityIcons
            name={isFavorite ? "heart" : "heart-outline"}
            size={28}
            color={isFavorite ? "#ff6b8a" : "#9fe3d8"}
          />
        </Pressable>
      ) : null}

      <Pressable style={styles.catalogCardPressable} onPress={onPress}>
        {product?.imageUrl ? (
          <Image
            source={{ uri: product.imageUrl }}
            style={styles.catalogImage}
          />
        ) : (
          <View style={[styles.catalogImage, styles.catalogImageFallback]}>
            <Text style={styles.catalogMuted}>Sin imagen</Text>
          </View>
        )}

        <Text style={styles.catalogProductName}>{product?.name || "-"}</Text>
        <Text style={styles.catalogProductDescription}>
          {product?.shortDescription || "Sin descripcion"}
        </Text>
        <Text style={styles.catalogProductMeta}>
          {product?.category?.name || "Sin categoria"} |{" "}
          {product?.vendor?.name || "Sin vendedor"}
        </Text>
        <Text style={styles.catalogProductPrice}>
          {formatPrice(
            product?.price?.amount || 0,
            product?.price?.currency || "CLP",
          )}
        </Text>

        <Text style={styles.catalogProductStock}>
          {canAdd
            ? `Stock disponible: ${getProductStock(product)}`
            : "Sin stock"}
        </Text>
      </Pressable>

      {onAddToCart ? (
        <View style={styles.catalogCardActions}>
          {cartQuantity > 0 ? (
            <Text style={styles.cartInlineStatus}>
              En carrito: {cartQuantity}
            </Text>
          ) : null}
          <Pressable
            style={[styles.cartAddButton, !canAdd && styles.buttonDisabled]}
            onPress={() => onAddToCart(product)}
            disabled={!canAdd}
          >
            <MaterialCommunityIcons
              name="cart-plus"
              size={18}
              color="#0b1f29"
            />
            <Text style={styles.cartAddButtonText}>
              {canAdd ? "Agregar" : "Sin stock"}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
};

const CatalogScreen = ({
  session,
  onBack,
  onOpenProduct,
  onAddToCart,
  onToggleFavorite,
  favoriteProductIds,
  getCartQuantity,
  cartCount,
  onOpenCart,
}) => {
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedVendor, setSelectedVendor] = useState("");
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedLocation, setSelectedLocation] = useState("");
  const [selectedProductType, setSelectedProductType] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [searchHistory, setSearchHistory] = useState([]);
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [catalogData, setCatalogData] = useState({
    products: [],
    total: 0,
    totalPages: 1,
    page: 1,
    filters: {
      categories: [],
      vendors: [],
      brands: [],
      locations: [],
      productTypes: [],
    },
  });
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 260);

    return () => clearTimeout(timeoutId);
  }, [searchInput]);

  useEffect(() => {
    const query = searchInput.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      setLoadingSuggestions(false);
      return;
    }

    let mounted = true;
    const timeoutId = setTimeout(async () => {
      setLoadingSuggestions(true);
      try {
        const queryString = toQueryString({ q: query });
        const data = await callApi({
          endpoint: `/catalog/suggestions?${queryString}`,
          method: "GET",
          token: session?.accessToken,
        });

        if (!mounted) return;
        setSuggestions(data?.suggestions || []);
        setShowSuggestions(true);
      } catch (_error) {
        if (!mounted) return;
        setSuggestions([]);
        setShowSuggestions(false);
      } finally {
        if (mounted) setLoadingSuggestions(false);
      }
    }, 220);

    return () => {
      mounted = false;
      clearTimeout(timeoutId);
    };
  }, [searchInput, session?.accessToken]);

  useEffect(() => {
    let mounted = true;
    const loadCatalog = async () => {
      setLoading(true);
      setErrorMessage("");

      try {
        const queryString = toQueryString({
          page,
          limit: 12,
          q: searchQuery,
          category: selectedCategory,
          vendor: selectedVendor,
          brand: selectedBrand,
          location: selectedLocation,
          productType: selectedProductType,
          minPrice,
          maxPrice,
          featured: featuredOnly ? true : "",
          available: onlyAvailable ? true : "",
        });

        const data = await callApi({
          endpoint: `/catalog/products?${queryString}`,
          method: "GET",
          token: session?.accessToken,
        });

        if (!mounted) return;
        setCatalogData({
          products: data?.products || [],
          total: data?.total || 0,
          totalPages: data?.totalPages || 1,
          page: data?.page || 1,
          filters: data?.filters || {
            categories: [],
            vendors: [],
            brands: [],
            locations: [],
            productTypes: [],
          },
        });
      } catch (error) {
        if (!mounted) return;
        setErrorMessage(error?.message || "No se pudo cargar el catalogo.");
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadCatalog();

    return () => {
      mounted = false;
    };
  }, [
    page,
    reloadTick,
    searchQuery,
    selectedCategory,
    selectedVendor,
    selectedBrand,
    selectedLocation,
    selectedProductType,
    minPrice,
    maxPrice,
    featuredOnly,
    onlyAvailable,
    session?.accessToken,
  ]);

  const applyCategory = (slug) => {
    setSelectedCategory(slug);
    setPage(1);
  };

  const applyVendor = (slug) => {
    setSelectedVendor(slug);
    setPage(1);
  };

  const toggleFeatured = () => {
    setFeaturedOnly((previous) => !previous);
    setPage(1);
  };

  const toggleAvailable = () => {
    setOnlyAvailable((previous) => !previous);
    setPage(1);
  };
  const saveSearchHistory = (text) => {
    const clean = text.trim();

    if (!clean) return;

    setSearchHistory((current) => {
      const withoutDuplicate = current.filter(
        (item) => item.toLowerCase() !== clean.toLowerCase(),
      );

      return [clean, ...withoutDuplicate].slice(0, 5);
    });
  };

  const onSuggestionPress = (text) => {
    setSearchInput(text);
    setSearchQuery(text.trim());
    saveSearchHistory(text);
    setShowSuggestions(false);
    setPage(1);
  };

  const goPreviousPage = () => {
    if (page <= 1) return;
    setPage((current) => current - 1);
  };

  const goNextPage = () => {
    if (page >= catalogData.totalPages) return;
    setPage((current) => current + 1);
  };

  const clearFilters = () => {
    setSelectedCategory("");
    setSelectedVendor("");
    setSelectedBrand("");
    setSelectedLocation("");
    setSelectedProductType("");
    setMinPrice("");
    setMaxPrice("");
    setFeaturedOnly(false);
    setOnlyAvailable(false);
    setPage(1);
  };

  const selectedCategoryLabel =
    selectedCategory === ""
      ? "Todas"
      : catalogData.filters.categories.find(
          (category) => category.slug === selectedCategory,
        )?.name || "Seleccionar";

  const selectedVendorLabel =
    selectedVendor === ""
      ? "Todos"
      : catalogData.filters.vendors.find(
          (vendor) => vendor.slug === selectedVendor,
        )?.name || "Seleccionar";

  const selectedBrandLabel = selectedBrand || "Todas";
  const selectedLocationLabel = selectedLocation || "Todas";
  const selectedProductTypeLabel = selectedProductType || "Todos";
  const activeFilterLabels = [
    selectedCategory ? `Categoria: ${selectedCategoryLabel}` : null,
    selectedVendor ? `Vendedor: ${selectedVendorLabel}` : null,
    selectedBrand ? `Marca: ${selectedBrandLabel}` : null,
    selectedLocation ? `Ubicacion: ${selectedLocationLabel}` : null,
    selectedProductType ? `Tipo: ${selectedProductTypeLabel}` : null,
    minPrice ? `Min: ${formatPrice(Number(minPrice) || 0)}` : null,
    maxPrice ? `Max: ${formatPrice(Number(maxPrice) || 0)}` : null,
    featuredOnly ? "Destacados" : null,
    onlyAvailable ? "Con stock" : null,
  ].filter(Boolean);
  const activeFilterCount = activeFilterLabels.length;

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.catalogContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.catalogHeaderRow}>
        <View style={styles.catalogHeaderCopy}>
          <Text style={styles.formTitle}>Catalogo de productos</Text>
          <Text style={styles.formSubtitle}>
            Explora productos, busca por texto y filtra por categoria o
            vendedor.
          </Text>
        </View>
        <View style={styles.catalogHeaderActions}>
          <HeaderBackShortcut onPress={onBack} />
          {onOpenCart ? (
            <CartShortcut count={cartCount} onPress={onOpenCart} />
          ) : null}
        </View>
      </View>

      <TextField
        label="Buscar producto"
        value={searchInput}
        onChangeText={(text) => {
          setSearchInput(text);
          setPage(1);

          if (!text.trim()) {
            setShowSuggestions(false);
          }

          if (text.trim().length >= 2) {
            saveSearchHistory(text);
          }
        }}
        placeholder="Ej: filtro, bateria, freno"
      />

      {searchHistory.length > 0 ? (
        <View style={styles.suggestionsCard}>
          <Text style={styles.catalogMuted}>Historial de busqueda</Text>
          {searchHistory.map((item) => (
            <Pressable
              key={item}
              style={styles.suggestionItem}
              onPress={() => onSuggestionPress(item)}
            >
              <Text style={styles.suggestionText}>{item}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {loadingSuggestions ? (
        <Text style={styles.catalogMuted}>Buscando sugerencias...</Text>
      ) : null}

      {showSuggestions && suggestions.length > 0 ? (
        <View style={styles.suggestionsCard}>
          {suggestions.map((suggestion) => (
            <View key={suggestion.id} style={styles.suggestionRow}>
              <Pressable
                style={styles.suggestionItemMain}
                onPress={() => onSuggestionPress(suggestion.text)}
              >
                <Text style={styles.suggestionText}>{suggestion.text}</Text>
                {suggestion.product ? (
                  <Text style={styles.suggestionMeta}>
                    {formatPrice(
                      suggestion.product.price?.amount || 0,
                      suggestion.product.price?.currency || "CLP",
                    )}
                  </Text>
                ) : null}
              </Pressable>
              {suggestion.product && onAddToCart ? (
                <Pressable
                  style={[
                    styles.suggestionCartButton,
                    !isProductAvailable(suggestion.product) &&
                      styles.buttonDisabled,
                  ]}
                  onPress={() => onAddToCart(suggestion.product)}
                  disabled={!isProductAvailable(suggestion.product)}
                >
                  <MaterialCommunityIcons
                    name="cart-plus"
                    size={18}
                    color="#0b1f29"
                  />
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.catalogFilterToolbar}>
        <Pressable
          style={[
            styles.catalogFilterButton,
            filtersOpen && styles.catalogFilterButtonActive,
          ]}
          onPress={() => setFiltersOpen((current) => !current)}
        >
          <MaterialCommunityIcons
            name="filter-variant"
            size={20}
            color={filtersOpen ? "#0b1f29" : "#90fff9"}
          />
          <Text
            style={[
              styles.catalogFilterButtonText,
              filtersOpen && styles.catalogFilterButtonTextActive,
            ]}
          >
            Filtros{activeFilterCount ? ` (${activeFilterCount})` : ""}
          </Text>
          <MaterialCommunityIcons
            name={filtersOpen ? "chevron-up" : "chevron-down"}
            size={20}
            color={filtersOpen ? "#0b1f29" : "#90fff9"}
          />
        </Pressable>

        {activeFilterCount > 0 ? (
          <Pressable style={styles.clearFiltersButton} onPress={clearFilters}>
            <Text style={styles.clearFiltersText}>Limpiar</Text>
          </Pressable>
        ) : null}
      </View>

      {activeFilterCount > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.activeFiltersContent}
        >
          {activeFilterLabels.map((label) => (
            <View key={label} style={styles.activeFilterChip}>
              <Text style={styles.activeFilterChipText}>{label}</Text>
            </View>
          ))}
        </ScrollView>
      ) : null}

      {filtersOpen ? (
        <View style={styles.compactFiltersPanel}>
          <View style={styles.compactFilterToggles}>
            <FilterPill
              label={featuredOnly ? "Destacados: SI" : "Destacados"}
              active={featuredOnly}
              onPress={toggleFeatured}
            />
            <FilterPill
              label={onlyAvailable ? "Con stock: SI" : "Con stock"}
              active={onlyAvailable}
              onPress={toggleAvailable}
            />
          </View>

          <View style={styles.compactPriceRow}>
            <View style={styles.compactPriceField}>
              <Text style={styles.compactPriceLabel}>Precio minimo</Text>
              <TextInput
                style={styles.compactPriceInput}
                value={minPrice}
                onChangeText={(text) => {
                  setMinPrice(text);
                  setPage(1);
                }}
                placeholder="5000"
                placeholderTextColor="#7d9ab0"
                keyboardType="numeric"
              />
            </View>
            <View style={styles.compactPriceField}>
              <Text style={styles.compactPriceLabel}>Precio maximo</Text>
              <TextInput
                style={styles.compactPriceInput}
                value={maxPrice}
                onChangeText={(text) => {
                  setMaxPrice(text);
                  setPage(1);
                }}
                placeholder="50000"
                placeholderTextColor="#7d9ab0"
                keyboardType="numeric"
              />
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.compactFilterGroupsContent}
          >
            <CompactFilterGroup
              title="Categorias"
              options={catalogData.filters?.categories || []}
              selectedValue={selectedCategory}
              onSelect={applyCategory}
              allLabel="Todas"
            />
            <CompactFilterGroup
              title="Vendedores"
              options={catalogData.filters?.vendors || []}
              selectedValue={selectedVendor}
              onSelect={applyVendor}
              allLabel="Todos"
            />
            <CompactFilterGroup
              title="Marcas"
              options={catalogData.filters?.brands || []}
              selectedValue={selectedBrand}
              onSelect={(value) => {
                setSelectedBrand(value);
                setPage(1);
              }}
              allLabel="Todas"
            />
            <CompactFilterGroup
              title="Ubicacion"
              options={catalogData.filters?.locations || []}
              selectedValue={selectedLocation}
              onSelect={(value) => {
                setSelectedLocation(value);
                setPage(1);
              }}
              allLabel="Todas"
            />
            <CompactFilterGroup
              title="Tipo"
              options={catalogData.filters?.productTypes || []}
              selectedValue={selectedProductType}
              onSelect={(value) => {
                setSelectedProductType(value);
                setPage(1);
              }}
              allLabel="Todos"
            />
          </ScrollView>
        </View>
      ) : null}

      <Text style={styles.catalogCounter}>
        Resultados: {catalogData.total} (pagina {page} de{" "}
        {catalogData.totalPages})
      </Text>

      {loading ? (
        <View style={styles.catalogStatusBox}>
          <ActivityIndicator color="#20b2aa" />
          <Text style={styles.catalogMuted}>Cargando productos...</Text>
        </View>
      ) : null}

      {!loading && errorMessage ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogErrorText}>{errorMessage}</Text>
          <Pressable
            style={styles.secondaryButton}
            onPress={() => setReloadTick((current) => current + 1)}
          >
            <Text style={styles.secondaryButtonText}>Reintentar</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && !errorMessage && catalogData.products.length === 0 ? (
        <Text style={styles.catalogMuted}>
          No se encontraron productos para estos filtros.
        </Text>
      ) : null}

      {!loading && !errorMessage
        ? catalogData.products.map((product) => (
            <CatalogProductCard
              key={product.id}
              product={product}
              onAddToCart={onAddToCart}
              onToggleFavorite={onToggleFavorite}
              isFavorite={favoriteProductIds.includes(product.id)}
              cartQuantity={getCartQuantity(product.id)}
              onPress={() => {
                setShowSuggestions(false);
                onOpenProduct(product.id);
              }}
            />
          ))
        : null}

      <View style={styles.paginationRow}>
        <Pressable
          style={[
            styles.secondaryButton,
            styles.paginationButton,
            page <= 1 && styles.buttonDisabled,
          ]}
          onPress={goPreviousPage}
          disabled={page <= 1}
        >
          <Text style={styles.secondaryButtonText}>Anterior</Text>
        </Pressable>
        <Pressable
          style={[
            styles.secondaryButton,
            styles.paginationButton,
            page >= catalogData.totalPages && styles.buttonDisabled,
          ]}
          onPress={goNextPage}
          disabled={page >= catalogData.totalPages}
        >
          <Text style={styles.secondaryButtonText}>Siguiente</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const CatalogDetailScreen = ({
  session,
  productId,
  onBack,
  onOpenProduct,
  onAddToCart,
  getCartQuantity,
  cartCount,
  onOpenCart,
}) => {
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!productId) return;

    let mounted = true;
    const loadDetail = async () => {
      setLoading(true);
      setErrorMessage("");

      try {
        const data = await callApi({
          endpoint: `/catalog/products/${productId}`,
          method: "GET",
          token: session?.accessToken,
        });

        if (!mounted) return;
        setDetail(data);
      } catch (error) {
        if (!mounted) return;
        setErrorMessage(error?.message || "No se pudo cargar el detalle.");
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadDetail();

    return () => {
      mounted = false;
    };
  }, [productId, session?.accessToken]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.catalogContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.catalogHeaderRow}>
        <Text style={[styles.formTitle, styles.catalogHeaderTitle]}>
          Detalle de producto
        </Text>
        {onOpenCart ? (
          <CartShortcut count={cartCount} onPress={onOpenCart} />
        ) : null}
      </View>

      {loading ? (
        <View style={styles.catalogStatusBox}>
          <ActivityIndicator color="#20b2aa" />
          <Text style={styles.catalogMuted}>Cargando detalle...</Text>
        </View>
      ) : null}

      {!loading && errorMessage ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogErrorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {!loading && !errorMessage && detail?.product ? (
        <View style={styles.detailCard}>
          <Image
            source={{ uri: detail.product.imageUrl }}
            style={styles.detailImage}
          />
          <Text style={styles.detailTitle}>{detail.product.name}</Text>
          <Text style={styles.catalogProductPrice}>
            {formatPrice(
              detail.product.price.amount,
              detail.product.price.currency || "CLP",
            )}
          </Text>
          <Text style={styles.detailDescription}>
            {detail.product.description || detail.product.shortDescription}
          </Text>

          <Text style={styles.userLabel}>Categoria</Text>
          <Text style={styles.userValue}>{detail.product.category.name}</Text>

          <Text style={styles.userLabel}>Vendedor</Text>
          <Text style={styles.userValue}>{detail.product.vendor.name}</Text>

          <Text style={styles.userLabel}>Ciudad</Text>
          <Text style={styles.userValue}>
            {detail.product.vendor.city || "-"}
          </Text>

          <Text style={styles.userLabel}>Disponibilidad</Text>
          <Text style={styles.userValue}>
            {detail.product.availability.inStock
              ? `${detail.product.availability.stock} unidades`
              : "Sin stock"}
          </Text>

          <Text style={styles.userLabel}>Opciones de compra</Text>
          {(detail.product.purchaseOptions || []).map((option) => (
            <Text key={option} style={styles.detailBullet}>
              - {option}
            </Text>
          ))}

          {onAddToCart && getCartQuantity(detail.product.id) > 0 ? (
            <Text style={styles.cartInlineStatus}>
              En carrito: {getCartQuantity(detail.product.id)}
            </Text>
          ) : null}

          {onAddToCart ? (
            <Pressable
              style={[
                styles.primaryButton,
                !isProductAvailable(detail.product) && styles.buttonDisabled,
              ]}
              onPress={() => onAddToCart(detail.product)}
              disabled={!isProductAvailable(detail.product)}
            >
              <View style={styles.buttonContentRow}>
                <MaterialCommunityIcons
                  name="cart-plus"
                  size={20}
                  color="#0b1f29"
                />
                <Text style={styles.primaryButtonText}>
                  {isProductAvailable(detail.product)
                    ? "Agregar al carrito"
                    : "Sin stock"}
                </Text>
              </View>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!loading && !errorMessage ? (
        <View style={styles.relatedContainer}>
          <Text style={styles.relatedTitle}>Te puede interesar</Text>
          {(detail?.relatedProducts || []).length === 0 ? (
            <Text style={styles.catalogMuted}>
              No hay relacionados por ahora.
            </Text>
          ) : (
            (detail?.relatedProducts || []).map((item) => (
              <CatalogProductCard
                key={item.id}
                product={item}
                onAddToCart={onAddToCart}
                cartQuantity={getCartQuantity(item.id)}
                onPress={() => onOpenProduct(item.id)}
              />
            ))
          )}
        </View>
      ) : null}

      <Pressable
        style={[styles.secondaryButton, styles.backActionButton]}
        onPress={onBack}
      >
        <Text style={styles.secondaryButtonText}>Volver al catalogo</Text>
      </Pressable>
    </ScrollView>
  );
};
const FavoritesScreen = ({
  favorites,
  onBack,
  onOpenProduct,
  onAddToCart,
  onToggleFavorite,
  getCartQuantity,
}) => (
  <ScrollView
    contentContainerStyle={[
      styles.catalogContainer,
      styles.scrollContentSafeBottom,
    ]}
  >
    <Text style={styles.formTitle}>Productos favoritos</Text>
    <Text style={styles.formSubtitle}>
      Revisa los productos que guardaste para verlos mas tarde.
    </Text>

    {favorites.length === 0 ? (
      <View style={styles.catalogStatusBox}>
        <MaterialCommunityIcons
          name="heart-outline"
          size={42}
          color="#9fe3d8"
        />
        <Text style={styles.catalogMuted}>
          Todavia no tienes productos favoritos.
        </Text>
      </View>
    ) : null}

    {favorites.map((favorite) =>
      favorite.product ? (
        <CatalogProductCard
          key={favorite.id}
          product={favorite.product}
          onAddToCart={onAddToCart}
          onToggleFavorite={onToggleFavorite}
          isFavorite={true}
          cartQuantity={getCartQuantity(favorite.product.id)}
          onPress={() => onOpenProduct(favorite.product.id)}
        />
      ) : null,
    )}

    <Pressable
      style={[styles.secondaryButton, styles.backActionButton]}
      onPress={onBack}
    >
      <Text style={styles.secondaryButtonText}>Volver al dashboard</Text>
    </Pressable>
  </ScrollView>
);

const buildEmptyVendorProductForm = (session) => ({
  vendorName: session?.user?.name || "",
  vendorCity: "",
  name: "",
  categoryId: "",
  price: "",
  description: "",
  stock: "0",
  imageUrl: "",
  brand: "",
  location: "",
  productType: "",
  condition: "NUEVO",
});

const buildVendorProductFormFromProduct = (product, vendor, session) => ({
  vendorName:
    vendor?.name || product?.vendor?.name || session?.user?.name || "",
  vendorCity: vendor?.city || product?.vendor?.city || "",
  name: product?.name || "",
  categoryId: product?.category?.id || "",
  price: String(product?.price?.amount ?? product?.price ?? ""),
  description: product?.description || "",
  stock: String(product?.stock ?? 0),
  imageUrl: product?.imageUrl || "",
  brand: product?.brand || "",
  location: product?.location || "",
  productType: product?.productType || "",
  condition: product?.condition || "NUEVO",
});

const buildVendorCommerceForm = (vendor, session) => ({
  vendorName: vendor?.name || session?.user?.name || "",
  vendorCity: vendor?.city || "Antofagasta",
  vendorAddress: vendor?.address || "",
  vendorPhone: vendor?.phone || session?.user?.phone || "",
  vendorEmail: vendor?.email || session?.user?.email || "",
});

const buildVendorAddressSuggestion = (vendor) => {
  const latitude = toCoordinateNumber(vendor?.latitude);
  const longitude = toCoordinateNumber(vendor?.longitude);

  if (!vendor?.address || !isAntofagastaCoordinate({ latitude, longitude })) {
    return null;
  }

  return {
    id: `vendor:${vendor.id}`,
    title: trimToLength(vendor.address.split(",")[0] || vendor.name, 70),
    subtitle: trimToLength(vendor.sector || "Antofagasta, Chile", 95),
    address: vendor.address,
    latitude,
    longitude,
  };
};

const VendorProductsScreen = ({ session, onBack }) => {
  const [products, setProducts] = useState([]);
  const [vendor, setVendor] = useState(null);
  const [vendorOrders, setVendorOrders] = useState([]);
  const [loadingVendorOrders, setLoadingVendorOrders] = useState(false);
  const [updatingVendorOrderId, setUpdatingVendorOrderId] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCommerce, setSavingCommerce] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [selectedProductImageDataUri, setSelectedProductImageDataUri] =
    useState("");
  const [form, setForm] = useState(() => buildEmptyVendorProductForm(session));
  const [commerceForm, setCommerceForm] = useState(() =>
    buildVendorCommerceForm(null, session),
  );
  const [commerceAddressSuggestion, setCommerceAddressSuggestion] =
    useState(null);

  const isVendorUser = session?.user?.role === "VENDEDOR";
  const selectedCategory = categories.find(
    (category) => category.id === form.categoryId,
  );

  const updateFormField = (fieldName, value) => {
    setForm((currentForm) => ({
      ...currentForm,
      [fieldName]: value,
    }));
  };

  const updateCommerceField = (fieldName, value) => {
    setCommerceForm((currentForm) => ({
      ...currentForm,
      [fieldName]: value,
    }));
  };

  const updateCommerceAddress = (value) => {
    updateCommerceField("vendorAddress", value);

    if (
      commerceAddressSuggestion &&
      commerceAddressSuggestion.address !== String(value || "").trim()
    ) {
      setCommerceAddressSuggestion(null);
    }
  };

  const resetForm = () => {
    setEditingProduct(null);
    setSelectedProductImageDataUri("");
    setCategoriesOpen(false);
    setForm(buildEmptyVendorProductForm(session));
  };

  const loadCategories = async () => {
    if (!session?.user?.id || !isVendorUser) return;

    try {
      const queryString = toQueryString({ userId: session.user.id });
      const data = await callApi({
        endpoint: `/vendor-products/categories?${queryString}`,
        method: "GET",
        token: session?.accessToken,
      });

      setCategories(data?.categories || []);
    } catch (error) {
      setErrorMessage(error.message || "No se pudieron cargar categorias.");
    }
  };

  const loadProducts = async () => {
    if (!session?.user?.id || !isVendorUser) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage("");

    try {
      const queryString = toQueryString({ userId: session.user.id });
      const data = await callApi({
        endpoint: `/vendor-products?${queryString}`,
        method: "GET",
        token: session?.accessToken,
      });

      const loadedVendor = data?.vendor || null;

      setVendor(loadedVendor);
      setCommerceForm(buildVendorCommerceForm(loadedVendor, session));
      setCommerceAddressSuggestion(buildVendorAddressSuggestion(loadedVendor));
      setProducts(data?.products || []);
    } catch (error) {
      setErrorMessage(error.message || "No se pudieron cargar productos.");
    } finally {
      setLoading(false);
    }
  };

  const loadVendorOrders = async () => {
    if (!session?.user?.id || !isVendorUser) return;

    setLoadingVendorOrders(true);

    try {
      const queryString = toQueryString({ userId: session.user.id });
      const data = await callApi({
        endpoint: `/orders/vendor?${queryString}`,
        method: "GET",
        token: session?.accessToken,
      });

      setVendorOrders(data?.orders || []);
    } catch (error) {
      Alert.alert(
        "Pedidos del comercio",
        error.message || "No se pudieron cargar los pedidos del comercio.",
      );
    } finally {
      setLoadingVendorOrders(false);
    }
  };

  const updateVendorOrder = async (order, status) => {
    if (!session?.user?.id || !order?.id || updatingVendorOrderId) return;

    setUpdatingVendorOrderId(order.id);

    try {
      const data = await callApi({
        endpoint: `/orders/${order.id}/vendor-status`,
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session.user.id,
          status,
        },
      });

      const updatedOrder = data?.order || { ...order, status };

      setVendorOrders((currentOrders) =>
        currentOrders.map((item) =>
          item.id === updatedOrder.id ? updatedOrder : item,
        ),
      );

      await loadVendorOrders();

      Alert.alert(
        "Pedido actualizado",
        status === "EN_PREPARACION"
          ? "El pedido ahora esta en preparacion."
          : "El pedido fue despachado correctamente.",
      );
    } catch (error) {
      Alert.alert(
        "Pedido",
        error.message || "No se pudo actualizar el estado del pedido.",
      );
    } finally {
      setUpdatingVendorOrderId(null);
    }
  };

  const saveCommerceProfile = async () => {
    if (!session?.user?.id || !isVendorUser || savingCommerce) return;

    const cleanName = commerceForm.vendorName.trim();
    const cleanAddress = commerceForm.vendorAddress.trim();
    const addressMatches =
      commerceAddressSuggestion?.address === cleanAddress;

    if (cleanName.length < 2) {
      Alert.alert("Faltan datos", "Ingresa el nombre del comercio.");
      return;
    }

    if (cleanAddress && cleanAddress.length < 8) {
      Alert.alert(
        "Direccion incompleta",
        "Ingresa calle y numero del comercio.",
      );
      return;
    }

    setSavingCommerce(true);

    try {
      const pickupDestination = cleanAddress
        ? await geocodeDeliveryAddress(
            cleanAddress,
            addressMatches ? commerceAddressSuggestion : null,
          )
        : buildDeliveryDestinationFallback();

      const data = await callApi({
        endpoint: "/vendor-products/profile",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session.user.id,
          vendorName: cleanName,
          vendorCity: commerceForm.vendorCity.trim() || "Antofagasta",
          vendorAddress: cleanAddress || null,
          vendorPhone: commerceForm.vendorPhone.trim() || null,
          vendorEmail: commerceForm.vendorEmail.trim() || null,
          vendorLatitude: pickupDestination.destinationLatitude,
          vendorLongitude: pickupDestination.destinationLongitude,
          vendorSector: pickupDestination.destinationSector,
        },
      });

      const savedVendor = data?.vendor || null;

      setVendor(savedVendor);
      setCommerceForm(buildVendorCommerceForm(savedVendor, session));
      setCommerceAddressSuggestion(buildVendorAddressSuggestion(savedVendor));

      Alert.alert(
        "Comercio guardado",
        "La direccion de retiro quedo lista para el repartidor.",
      );
    } catch (error) {
      Alert.alert(
        "No se pudo guardar",
        error.message || "Revisa los datos del comercio e intenta nuevamente.",
      );
    } finally {
      setSavingCommerce(false);
    }
  };

  const pickProductImage = async () => {
    try {
      const permissionResult =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          "Permiso requerido",
          "Debes permitir acceso a la galeria para seleccionar una imagen.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.75,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const selectedAsset = result.assets[0];
        const mimeType = selectedAsset.mimeType || "image/jpeg";
        const imageDataUri = selectedAsset.base64
          ? `data:${mimeType};base64,${selectedAsset.base64}`
          : "";

        updateFormField("imageUrl", selectedAsset.uri);
        setSelectedProductImageDataUri(imageDataUri);

        if (!imageDataUri) {
          Alert.alert(
            "Aviso",
            "La imagen se puede previsualizar, pero no se pudo preparar para subirla.",
          );
        }
      }
    } catch (_error) {
      Alert.alert("Error", "No se pudo seleccionar la imagen.");
    }
  };

  const startCreate = () => {
    resetForm();
    setFormOpen(true);
  };

  const startEdit = (product) => {
    setEditingProduct(product);
    setSelectedProductImageDataUri("");
    setCategoriesOpen(false);
    setForm(buildVendorProductFormFromProduct(product, vendor, session));
    setFormOpen(true);
  };

  const submitProduct = async () => {
    if (!session?.user?.id || !isVendorUser) return;

    const priceValue = Number(form.price);
    const stockValue = Number(form.stock);
    let finalImageUrl = form.imageUrl.trim();

    if (!form.name.trim() || form.name.trim().length < 2) {
      Alert.alert("Faltan datos", "Ingresa el nombre del producto.");
      return;
    }

    if (!form.categoryId) {
      Alert.alert("Faltan datos", "Selecciona una categoria.");
      return;
    }

    if (!Number.isInteger(priceValue) || priceValue <= 0) {
      Alert.alert("Precio invalido", "El precio debe ser mayor a cero.");
      return;
    }

    if (!form.description.trim() || form.description.trim().length < 10) {
      Alert.alert(
        "Descripcion incompleta",
        "La descripcion debe tener al menos 10 caracteres.",
      );
      return;
    }

    if (!Number.isInteger(stockValue) || stockValue < 0) {
      Alert.alert("Stock invalido", "El stock no puede ser negativo.");
      return;
    }

    if (!finalImageUrl) {
      Alert.alert("Imagen requerida", "Selecciona o ingresa una imagen.");
      return;
    }

    if (selectedProductImageDataUri) {
      setSaving(true);

      try {
        const uploadResult = await callApi({
          endpoint: "/uploads/product-image",
          token: session?.accessToken,
          body: {
            productId: editingProduct?.id || null,
            imageDataUri: selectedProductImageDataUri,
          },
        });

        finalImageUrl = uploadResult?.imageUrl || finalImageUrl;
      } catch (error) {
        setSaving(false);
        Alert.alert("No se pudo subir imagen", error.message);
        return;
      }
    } else if (!/^https?:\/\//i.test(finalImageUrl)) {
      Alert.alert(
        "Imagen no guardable",
        "Selecciona nuevamente la imagen para subirla o usa una URL https valida.",
      );
      return;
    }

    setSaving(true);

    try {
      const body = {
        userId: session.user.id,
        vendorName:
          commerceForm.vendorName.trim() ||
          vendor?.name ||
          form.vendorName.trim() ||
          null,
        vendorCity:
          commerceForm.vendorCity.trim() ||
          vendor?.city ||
          form.vendorCity.trim() ||
          null,
        name: form.name.trim(),
        categoryId: form.categoryId,
        price: priceValue,
        description: form.description.trim(),
        stock: stockValue,
        imageUrl: finalImageUrl,
        brand: form.brand.trim() || null,
        location: form.location.trim() || null,
        productType: form.productType.trim() || null,
        condition: form.condition.trim() || "NUEVO",
      };

      const data = await callApi({
        endpoint: editingProduct
          ? `/vendor-products/${editingProduct.id}`
          : "/vendor-products",
        method: editingProduct ? "PATCH" : "POST",
        token: session?.accessToken,
        body,
      });

      const savedProduct = data?.product;

      if (savedProduct) {
        setProducts((currentProducts) => {
          const exists = currentProducts.some(
            (product) => product.id === savedProduct.id,
          );

          if (exists) {
            return currentProducts.map((product) =>
              product.id === savedProduct.id ? savedProduct : product,
            );
          }

          return [savedProduct, ...currentProducts];
        });
        const savedProductVendor = savedProduct.vendor || vendor;

        setVendor(savedProductVendor);
        if (savedProductVendor) {
          setCommerceForm(buildVendorCommerceForm(savedProductVendor, session));
          setCommerceAddressSuggestion(
            buildVendorAddressSuggestion(savedProductVendor),
          );
        }
      }

      Alert.alert(
        "Correcto",
        editingProduct
          ? "Producto actualizado correctamente."
          : "Producto publicado correctamente.",
      );
      resetForm();
      setFormOpen(false);
      loadProducts();
    } catch (error) {
      Alert.alert("Error", error.message || "No se pudo guardar el producto.");
    } finally {
      setSaving(false);
    }
  };

  const toggleProductStatus = (product) => {
    if (!session?.user?.id) return;

    const nextIsActive = !product.isActive;

    Alert.alert(
      nextIsActive ? "Activar producto" : "Desactivar producto",
      nextIsActive
        ? "El producto volvera a aparecer en el catalogo publico."
        : "El producto dejara de aparecer en el catalogo publico.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: nextIsActive ? "Activar" : "Desactivar",
          style: nextIsActive ? "default" : "destructive",
          onPress: async () => {
            try {
              const data = await callApi({
                endpoint: `/vendor-products/${product.id}/status`,
                method: "PATCH",
                token: session?.accessToken,
                body: {
                  userId: session.user.id,
                  isActive: nextIsActive,
                },
              });

              const updatedProduct = data?.product;
              if (updatedProduct) {
                setProducts((currentProducts) =>
                  currentProducts.map((item) =>
                    item.id === updatedProduct.id ? updatedProduct : item,
                  ),
                );
              }
            } catch (error) {
              Alert.alert(
                "Error",
                error.message || "No se pudo cambiar el estado del producto.",
              );
            }
          },
        },
      ],
    );
  };

  useEffect(() => {
    loadProducts();
    loadCategories();
    loadVendorOrders();
  }, [session?.user?.id, session?.user?.role]);

  if (!isVendorUser) {
    return (
      <ScrollView
        contentContainerStyle={[
          styles.catalogContainer,
          styles.scrollContentSafeBottom,
        ]}
      >
        <Text style={styles.formTitle}>Mi comercio</Text>
        <View style={styles.catalogStatusBox}>
          <MaterialCommunityIcons
            name="storefront-outline"
            size={42}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>
            Esta seccion esta disponible solo para usuarios vendedores.
          </Text>
        </View>
        <Pressable
          style={[styles.secondaryButton, styles.backActionButton]}
          onPress={onBack}
        >
          <Text style={styles.secondaryButtonText}>Volver al dashboard</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.catalogContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.catalogHeaderRow}>
        <View style={styles.catalogHeaderCopy}>
          <Text style={styles.formTitle}>Mi comercio</Text>
          <Text style={styles.formSubtitle}>
            Publica, edita y controla la visibilidad de tus productos.
          </Text>
        </View>
        <Pressable
          style={styles.headerBackShortcut}
          onPress={() => {
            loadProducts();
            loadVendorOrders();
          }}
        >
          {loading ? (
            <ActivityIndicator color="#9fe3d8" />
          ) : (
            <MaterialCommunityIcons name="refresh" size={22} color="#9fe3d8" />
          )}
        </Pressable>
      </View>

      <View style={styles.vendorSummaryCard}>
        <View style={styles.vendorSummaryIcon}>
          <MaterialCommunityIcons
            name="storefront-outline"
            size={28}
            color="#0b1f29"
          />
        </View>
        <View style={styles.vendorSummaryCopy}>
          <Text style={styles.vendorSummaryTitle}>
            {vendor?.name || form.vendorName || session?.user?.name}
          </Text>
          <Text style={styles.vendorSummaryMeta}>
            {products.length} productos registrados
          </Text>
          <Text style={styles.vendorSummaryMeta}>
            {vendor?.address || "Direccion de retiro pendiente"}
          </Text>
        </View>
      </View>

      {errorMessage ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogErrorText}>{errorMessage}</Text>
        </View>
      ) : null}

      <View style={styles.vendorFormCard}>
        <Text style={styles.sectionTitle}>Datos del comercio</Text>

        <TextField
          label="Nombre del comercio *"
          value={commerceForm.vendorName}
          onChangeText={(value) => updateCommerceField("vendorName", value)}
          placeholder="Nombre visible del comercio"
        />

        <AddressAutocompleteField
          label="Direccion de retiro"
          value={commerceForm.vendorAddress}
          onChangeText={updateCommerceAddress}
          selectedSuggestion={commerceAddressSuggestion}
          onSelectSuggestion={setCommerceAddressSuggestion}
          placeholder="Calle, numero o local"
        />

        <TextField
          label="Ciudad"
          value={commerceForm.vendorCity}
          onChangeText={(value) => updateCommerceField("vendorCity", value)}
          placeholder="Antofagasta"
        />

        <TextField
          label="Telefono del comercio"
          value={commerceForm.vendorPhone}
          onChangeText={(value) => updateCommerceField("vendorPhone", value)}
          placeholder="+569..."
          keyboardType="phone-pad"
        />

        <TextField
          label="Correo del comercio"
          value={commerceForm.vendorEmail}
          onChangeText={(value) => updateCommerceField("vendorEmail", value)}
          placeholder="correo@dominio.com"
          keyboardType="email-address"
        />

        <Pressable
          style={[styles.primaryButton, savingCommerce && styles.buttonDisabled]}
          disabled={savingCommerce}
          onPress={saveCommerceProfile}
        >
          {savingCommerce ? (
            <ActivityIndicator color="#0b1f29" />
          ) : (
            <Text style={styles.primaryButtonText}>Guardar comercio</Text>
          )}
        </Pressable>
      </View>

      <Text style={styles.sectionTitle}>Pedidos del comercio</Text>

      {loadingVendorOrders ? (
        <View style={styles.catalogStatusBox}>
          <ActivityIndicator color="#9fe3d8" />
          <Text style={styles.catalogMuted}>Cargando pedidos...</Text>
        </View>
      ) : null}

      {!loadingVendorOrders && vendorOrders.length === 0 ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogMuted}>
            No hay pedidos pendientes para este comercio.
          </Text>
        </View>
      ) : null}

      {!loadingVendorOrders
        ? vendorOrders.map((order) => {
            const canPrepare = order.status === "RECIBIDO";
            const canDispatch = order.status === "EN_PREPARACION";
            const isUpdating = updatingVendorOrderId === order.id;

            return (
              <View key={order.id} style={styles.catalogCard}>
                <Text style={styles.catalogProductName}>
                  {order.orderNumber}
                </Text>

                <Text style={styles.catalogProductDescription}>
                  Estado: {getOrderStatusText(order.status, order.statusLabel)}
                </Text>

                <Text style={styles.catalogProductMeta}>
                  Cliente: {order.contact?.name || "Sin nombre"}
                </Text>

                <Text style={styles.catalogProductMeta}>
                  Direccion: {order.deliveryAddress}
                </Text>

                <Text style={styles.catalogProductPrice}>
                  {formatPrice(
                    order.totals?.total || 0,
                    order.totals?.currency,
                  )}
                </Text>

                {isUpdating ? (
                  <ActivityIndicator color="#9fe3d8" />
                ) : (
                  <View style={styles.catalogCardActions}>
                    {canPrepare ? (
                      <Pressable
                        style={styles.cartAddButton}
                        onPress={() =>
                          updateVendorOrder(order, "EN_PREPARACION")
                        }
                      >
                        <Text style={styles.cartAddButtonText}>
                          Preparar pedido
                        </Text>
                      </Pressable>
                    ) : null}

                    {canDispatch ? (
                      <Pressable
                        style={styles.cartAddButton}
                        onPress={() => updateVendorOrder(order, "DESPACHADO")}
                      >
                        <Text style={styles.cartAddButtonText}>
                          Despachar pedido
                        </Text>
                      </Pressable>
                    ) : null}

                    {!canPrepare && !canDispatch ? (
                      <Text style={styles.catalogMuted}>
                        Esperando repartidor.
                      </Text>
                    ) : null}
                  </View>
                )}
              </View>
            );
          })
        : null}

      <Pressable
        style={styles.primaryButton}
        onPress={formOpen ? () => setFormOpen(false) : startCreate}
      >
        <Text style={styles.primaryButtonText}>
          {formOpen ? "Cerrar formulario" : "Publicar producto"}
        </Text>
      </Pressable>

      {formOpen ? (
        <View style={styles.vendorFormCard}>
          <Text style={styles.sectionTitle}>
            {editingProduct ? "Editar producto" : "Nuevo producto"}
          </Text>

          <TextField
            label="Nombre del producto *"
            value={form.name}
            onChangeText={(value) => updateFormField("name", value)}
            placeholder="Ej: Filtro de aceite Bosch"
          />

          <View style={styles.field}>
            <Text style={styles.label}>Categoria *</Text>
            <Pressable
              style={styles.selector}
              onPress={() => setCategoriesOpen((current) => !current)}
            >
              <Text style={styles.selectorText}>
                {selectedCategory?.name || "Selecciona una categoria"}
              </Text>
              <Text style={styles.selectorHint}>Tocar para elegir</Text>
            </Pressable>
            {categoriesOpen ? (
              <View style={styles.optionColumn}>
                {categories.map((category) => (
                  <Pressable
                    key={category.id}
                    style={[
                      styles.optionButton,
                      form.categoryId === category.id &&
                        styles.optionButtonActive,
                    ]}
                    onPress={() => {
                      updateFormField("categoryId", category.id);
                      setCategoriesOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        styles.optionButtonText,
                        form.categoryId === category.id &&
                          styles.optionButtonTextActive,
                      ]}
                    >
                      {category.name}
                    </Text>
                  </Pressable>
                ))}
                {categories.length === 0 ? (
                  <Text style={styles.catalogMuted}>
                    No hay categorias disponibles.
                  </Text>
                ) : null}
              </View>
            ) : null}
          </View>

          <TextField
            label="Precio *"
            value={form.price}
            onChangeText={(value) =>
              updateFormField("price", value.replace(/[^0-9]/g, ""))
            }
            placeholder="12990"
            keyboardType="number-pad"
          />

          <MultilineTextField
            label="Descripcion *"
            value={form.description}
            onChangeText={(value) => updateFormField("description", value)}
            placeholder="Describe compatibilidad, estado y detalles relevantes."
          />

          <TextField
            label="Stock *"
            value={form.stock}
            onChangeText={(value) =>
              updateFormField("stock", value.replace(/[^0-9]/g, ""))
            }
            placeholder="10"
            keyboardType="number-pad"
          />

          <TextField
            label="Marca"
            value={form.brand}
            onChangeText={(value) => updateFormField("brand", value)}
            placeholder="Bosch, Toyota, Castrol..."
          />

          <TextField
            label="Tipo de producto"
            value={form.productType}
            onChangeText={(value) => updateFormField("productType", value)}
            placeholder="Repuesto, accesorio, aceite..."
          />

          <TextField
            label="Ubicacion"
            value={form.location}
            onChangeText={(value) => updateFormField("location", value)}
            placeholder="Sucursal o sector"
          />

          <Text style={styles.label}>Imagen *</Text>
          {form.imageUrl ? (
            <Image
              source={{ uri: form.imageUrl }}
              style={styles.vendorProductPreview}
            />
          ) : null}

          <Pressable style={styles.secondaryButton} onPress={pickProductImage}>
            <Text style={styles.secondaryButtonText}>Seleccionar imagen</Text>
          </Pressable>

          <TextField
            label="Imagen URL"
            value={form.imageUrl}
            onChangeText={(value) => {
              updateFormField("imageUrl", value);
              setSelectedProductImageDataUri("");
            }}
            placeholder="https://..."
          />

          <Pressable
            style={[styles.primaryButton, saving && styles.buttonDisabled]}
            disabled={saving}
            onPress={submitProduct}
          >
            {saving ? (
              <ActivityIndicator color="#0b1f29" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {editingProduct ? "Guardar cambios" : "Publicar producto"}
              </Text>
            )}
          </Pressable>
        </View>
      ) : null}

      <Text style={styles.sectionTitle}>Productos del comercio</Text>
      {loading ? (
        <View style={styles.catalogStatusBox}>
          <ActivityIndicator color="#9fe3d8" />
          <Text style={styles.catalogMuted}>Cargando productos...</Text>
        </View>
      ) : null}

      {!loading && products.length === 0 ? (
        <View style={styles.catalogStatusBox}>
          <MaterialCommunityIcons
            name="package-variant-closed"
            size={42}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>
            Aun no tienes productos publicados.
          </Text>
        </View>
      ) : null}

      {products.map((product) => (
        <View key={product.id} style={styles.catalogCard}>
          {product.imageUrl ? (
            <Image
              source={{ uri: product.imageUrl }}
              style={styles.catalogImage}
            />
          ) : (
            <View style={[styles.catalogImage, styles.catalogImageFallback]}>
              <Text style={styles.catalogMuted}>Sin imagen</Text>
            </View>
          )}
          <View style={styles.orderCardHeader}>
            <Text style={styles.orderNumber}>{product.name}</Text>
            <View
              style={[
                styles.orderStatusPill,
                !product.isActive && styles.vendorInactivePill,
              ]}
            >
              <Text style={styles.orderStatusText}>
                {product.isActive ? "Activo" : "Inactivo"}
              </Text>
            </View>
          </View>
          <Text style={styles.orderMeta}>
            {product.category?.name || "Sin categoria"} - Stock: {product.stock}
          </Text>
          <Text style={styles.catalogProductPrice}>
            {formatPrice(product.price?.amount || 0, product.price?.currency)}
          </Text>
          <Text style={styles.catalogProductDescription} numberOfLines={3}>
            {product.description}
          </Text>
          <View style={styles.vendorProductActions}>
            <Pressable
              style={[styles.secondaryButton, styles.vendorActionButton]}
              onPress={() => startEdit(product)}
            >
              <Text style={styles.secondaryButtonText}>Editar</Text>
            </Pressable>
            <Pressable
              style={[
                styles.secondaryButton,
                styles.vendorActionButton,
                !product.isActive && styles.vendorActivateButton,
              ]}
              onPress={() => toggleProductStatus(product)}
            >
              <Text style={styles.secondaryButtonText}>
                {product.isActive ? "Desactivar" : "Activar"}
              </Text>
            </Pressable>
          </View>
        </View>
      ))}

      <Pressable
        style={[styles.secondaryButton, styles.backActionButton]}
        onPress={onBack}
      >
        <Text style={styles.secondaryButtonText}>Volver al dashboard</Text>
      </Pressable>
    </ScrollView>
  );
};

const CartScreen = ({
  session,
  cartItems,
  onBack,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onConfirmOrder,
  onOrderConfirmed,
}) => {
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [selectedAddressSuggestion, setSelectedAddressSuggestion] =
    useState(null);
  const [paymentMethod, setPaymentMethod] = useState("TARJETA");
  const [contactName, setContactName] = useState(session?.user?.name || "");
  const [contactPhone, setContactPhone] = useState(session?.user?.phone || "");
  const [contactEmail, setContactEmail] = useState(session?.user?.email || "");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const selectedAddressMatches =
    selectedAddressSuggestion?.address === deliveryAddress.trim();
  const cartTotal = cartItems.reduce(
    (total, item) => total + item.priceAmount * item.quantity,
    0,
  );
  const cartItemCount = getCartItemCount(cartItems);
  const currency = cartItems[0]?.currency || "CLP";
  const canConfirm =
    cartItems.length > 0 &&
    deliveryAddress.trim().length >= 8 &&
    paymentMethod &&
    !confirming;

  const updateDeliveryAddress = (value) => {
    setDeliveryAddress(value);

    if (
      selectedAddressSuggestion &&
      selectedAddressSuggestion.address !== String(value || "").trim()
    ) {
      setSelectedAddressSuggestion(null);
    }
  };

  const decreaseQuantity = (item) => {
    if (item.quantity > 1) {
      onUpdateQuantity(item.id, item.quantity - 1);
      return;
    }

    Alert.alert(
      "Eliminar producto",
      `Si bajas la cantidad de ${item.name} a 0, se quitara del carrito.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: () => onRemoveItem(item.id),
        },
      ],
    );
  };

  const increaseQuantity = (item) => {
    if (item.quantity >= item.stock) {
      Alert.alert(
        "Stock maximo",
        "No hay mas unidades disponibles para este producto.",
      );
      return;
    }

    onUpdateQuantity(item.id, item.quantity + 1);
  };

  const confirmOrder = async () => {
    if (!session?.user?.id) {
      Alert.alert("Sesion requerida", "Debes iniciar sesion para confirmar.");
      return;
    }

    if (!canConfirm) {
      Alert.alert(
        "Faltan datos",
        "Ingresa una direccion valida y selecciona un metodo de pago.",
      );
      return;
    }

    setConfirming(true);
    let confirmedOrder = null;

    try {
      confirmedOrder = await onConfirmOrder({
        deliveryAddress: deliveryAddress.trim(),
        addressSuggestion: selectedAddressMatches
          ? selectedAddressSuggestion
          : null,
        paymentMethod,
        contactName: contactName.trim(),
        contactPhone: contactPhone.trim(),
        contactEmail: contactEmail.trim(),
        notes: notes.trim(),
      });

      setDeliveryAddress("");
      setSelectedAddressSuggestion(null);
      setNotes("");
    } catch (error) {
      Alert.alert(
        "No se pudo confirmar",
        error.message || "Revisa el resumen e intenta nuevamente.",
      );
    } finally {
      setConfirming(false);
    }

    if (confirmedOrder) {
      onOrderConfirmed(confirmedOrder);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.catalogContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <Text style={styles.formTitle}>Carrito</Text>
      <Text style={styles.formSubtitle}>
        Revisa productos, cantidades y total antes de continuar.
      </Text>

      {cartItems.length === 0 ? (
        <View style={styles.catalogStatusBox}>
          <MaterialCommunityIcons
            name="cart-outline"
            size={42}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>Tu carrito esta vacio.</Text>
        </View>
      ) : null}

      {cartItems.length > 0 ? (
        <View style={styles.cartSummaryRow}>
          <View style={styles.cartSummaryCard}>
            <Text style={styles.cartSummaryLabel}>Productos</Text>
            <Text style={styles.cartSummaryValue}>{cartItems.length}</Text>
          </View>
          <View style={styles.cartSummaryCard}>
            <Text style={styles.cartSummaryLabel}>Items</Text>
            <Text style={styles.cartSummaryValue}>{cartItemCount}</Text>
          </View>
        </View>
      ) : null}

      {cartItems.map((item) => {
        const atMaxStock = item.quantity >= item.stock;

        return (
          <View key={item.id} style={styles.cartItemCard}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={styles.cartImage} />
            ) : (
              <View style={[styles.cartImage, styles.catalogImageFallback]}>
                <Text style={styles.catalogMuted}>Sin imagen</Text>
              </View>
            )}

            <View style={styles.cartItemBody}>
              <Text style={styles.cartItemName}>{item.name}</Text>
              <Text style={styles.catalogProductPrice}>
                {formatPrice(item.priceAmount, item.currency)}
              </Text>
              <Text style={styles.catalogProductStock}>
                Stock disponible: {item.stock}
              </Text>
              <Text style={styles.cartQuantityLabel}>
                Cantidad seleccionada: {item.quantity}
              </Text>
              <Text style={styles.cartSubtotal}>
                Subtotal:{" "}
                {formatPrice(item.priceAmount * item.quantity, item.currency)}
              </Text>

              <View style={styles.cartQuantityRow}>
                <Pressable
                  style={styles.quantityButton}
                  onPress={() => decreaseQuantity(item)}
                >
                  <MaterialCommunityIcons
                    name="minus"
                    size={18}
                    color="#f9fbfd"
                  />
                </Pressable>
                <Text style={styles.quantityText}>{item.quantity}</Text>
                <Pressable
                  style={[
                    styles.quantityButton,
                    atMaxStock && styles.quantityButtonLimit,
                  ]}
                  onPress={() => increaseQuantity(item)}
                >
                  <MaterialCommunityIcons
                    name="plus"
                    size={18}
                    color="#f9fbfd"
                  />
                </Pressable>
                <Pressable
                  style={styles.cartRemoveButton}
                  onPress={() => onRemoveItem(item.id)}
                >
                  <MaterialCommunityIcons
                    name="trash-can-outline"
                    size={19}
                    color="#ffb6b6"
                  />
                </Pressable>
              </View>
              {atMaxStock ? (
                <Text style={styles.cartWarningText}>
                  Stock maximo disponible alcanzado.
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}

      {cartItems.length > 0 ? (
        <View style={styles.cartTotalBox}>
          <Text style={styles.cartTotalLabel}>Cantidad total de items</Text>
          <Text style={styles.cartTotalItems}>{cartItemCount}</Text>
          <Text style={styles.cartTotalLabel}>Total</Text>
          <Text style={styles.cartTotalValue}>
            {formatPrice(cartTotal, currency)}
          </Text>
          <Pressable style={styles.secondaryButton} onPress={onClearCart}>
            <Text style={styles.secondaryButtonText}>Vaciar carrito</Text>
          </Pressable>
        </View>
      ) : null}

      {cartItems.length > 0 ? (
        <View style={styles.checkoutBox}>
          <Text style={styles.sectionTitle}>Datos de entrega</Text>
          <AddressAutocompleteField
            label="Direccion de entrega *"
            value={deliveryAddress}
            onChangeText={updateDeliveryAddress}
            selectedSuggestion={selectedAddressSuggestion}
            onSelectSuggestion={setSelectedAddressSuggestion}
            placeholder="Calle, numero o lugar"
          />

          <Text style={styles.label}>Metodo de pago *</Text>
          <View style={styles.optionColumn}>
            {PAYMENT_METHOD_OPTIONS.map((option) => (
              <Pressable
                key={option.value}
                style={[
                  styles.optionButton,
                  paymentMethod === option.value && styles.optionButtonActive,
                ]}
                onPress={() => setPaymentMethod(option.value)}
              >
                <Text
                  style={[
                    styles.optionButtonText,
                    paymentMethod === option.value &&
                      styles.optionButtonTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextField
            label="Nombre de contacto"
            value={contactName}
            onChangeText={setContactName}
            placeholder="Persona que recibe"
          />
          <TextField
            label="Telefono de contacto"
            value={contactPhone}
            onChangeText={setContactPhone}
            placeholder="+569..."
            keyboardType="phone-pad"
          />
          <TextField
            label="Correo para comprobante"
            value={contactEmail}
            onChangeText={setContactEmail}
            placeholder="correo@dominio.com"
            keyboardType="email-address"
          />
          <TextField
            label="Observaciones"
            value={notes}
            onChangeText={setNotes}
            placeholder="Depto, referencias o indicaciones"
          />

          <View style={styles.finalSummaryBox}>
            <Text style={styles.cartTotalLabel}>Resumen final</Text>
            <Text style={styles.finalSummaryText}>
              {cartItemCount} items en {cartItems.length} productos
            </Text>
            <Text style={styles.finalSummaryText}>
              Total a pagar: {formatPrice(cartTotal, currency)}
            </Text>
          </View>

          <Pressable
            style={[
              styles.primaryButton,
              styles.checkoutConfirmButton,
              !canConfirm && styles.buttonDisabled,
            ]}
            disabled={!canConfirm}
            onPress={confirmOrder}
          >
            {confirming ? (
              <ActivityIndicator color="#0b1f29" />
            ) : (
              <Text style={styles.primaryButtonText}>Confirmar pedido</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      <Pressable
        style={[styles.secondaryButton, styles.backActionButton]}
        onPress={onBack}
      >
        <Text style={styles.secondaryButtonText}>Volver</Text>
      </Pressable>
    </ScrollView>
  );
};

const ConfirmationInfoItem = ({ icon, label, value, highlighted = false }) => (
  <View style={styles.confirmationInfoItem}>
    <MaterialCommunityIcons
      name={icon}
      size={20}
      color={highlighted ? "#ffd38a" : "#9fe3d8"}
    />
    <Text style={styles.confirmationInfoLabel}>{label}</Text>
    <Text
      style={[
        styles.confirmationInfoValue,
        highlighted && styles.confirmationInfoValueHighlight,
      ]}
    >
      {value || "-"}
    </Text>
  </View>
);

const OrderProductsSummary = ({ items = [], currency = "CLP" }) => {
  if (!items.length) {
    return (
      <Text style={styles.confirmationMuted}>
        El detalle de productos quedo disponible en Mis pedidos.
      </Text>
    );
  }

  return items.map((item) => (
    <View key={item.id} style={styles.confirmationProductRow}>
      <View style={styles.confirmationProductText}>
        <Text style={styles.confirmationProductName}>{item.name}</Text>
        <Text style={styles.confirmationProductMeta}>
          Cantidad: {item.quantity}
        </Text>
      </View>
      <Text style={styles.confirmationProductSubtotal}>
        {formatPrice(
          item.subtotal?.amount || 0,
          item.subtotal?.currency || currency,
        )}
      </Text>
    </View>
  ));
};

const OrderSuccessScreen = ({
  order,
  onGoDashboard,
  onGoOrders,
  onOpenOrder,
}) => {
  const currency = order?.totals?.currency || "CLP";
  const totalPaid = formatPrice(order?.totals?.total || 0, currency);
  const itemCount =
    order?.itemCount ||
    order?.items?.reduce((total, item) => total + item.quantity, 0) ||
    0;
  const initialStatus = getOrderStatusText(order?.status, order?.statusLabel);
  const estimatedTime = order?.estimatedDeliveryMinutes
    ? `${order.estimatedDeliveryMinutes} min aprox.`
    : formatDateTime(order?.estimatedDeliveryAt);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.catalogContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.successHero}>
        <MaterialCommunityIcons
          name="check-circle-outline"
          size={56}
          color="#9fe3d8"
        />
        <Text style={styles.formTitle}>Compra exitosa</Text>
        <Text style={styles.formSubtitle}>
          Tu pedido fue confirmado y quedo guardado en el historial.
        </Text>
      </View>

      {order ? (
        <View style={styles.confirmationCard}>
          <View style={styles.confirmationHeaderRow}>
            <View style={styles.confirmationIconBadge}>
              <MaterialCommunityIcons
                name="receipt"
                size={28}
                color="#0b1f29"
              />
            </View>
            <View style={styles.confirmationHeaderCopy}>
              <Text style={styles.confirmationEyebrow}>
                Confirmacion de compra
              </Text>
              <Text style={styles.confirmationTitle}>
                Pedido {order.orderNumber}
              </Text>
            </View>
          </View>

          <View style={styles.confirmationInfoGrid}>
            <ConfirmationInfoItem
              icon="format-list-numbered"
              label="Numero de pedido"
              value={order.orderNumber}
            />
            <ConfirmationInfoItem
              icon="clipboard-check-outline"
              label="Estado inicial"
              value={initialStatus}
            />
            <ConfirmationInfoItem
              icon="clock-outline"
              label="Tiempo estimado"
              value={estimatedTime}
            />
            <ConfirmationInfoItem
              icon="cash"
              label="Total pagado"
              value={totalPaid}
              highlighted
            />
          </View>

          <View style={styles.confirmationDivider} />

          <Text style={styles.confirmationSectionLabel}>
            Direccion de entrega
          </Text>
          <Text style={styles.confirmationAddress}>
            {order.deliveryAddress}
          </Text>

          <View style={styles.confirmationDivider} />

          <View style={styles.confirmationSectionHeader}>
            <Text style={styles.confirmationSectionLabel}>
              Resumen de productos
            </Text>
            <Text style={styles.confirmationCount}>{itemCount} items</Text>
          </View>
          <OrderProductsSummary items={order.items} currency={currency} />

          <View style={styles.confirmationTotalRow}>
            <Text style={styles.confirmationTotalLabel}>Total pagado</Text>
            <Text style={styles.confirmationTotalValue}>{totalPaid}</Text>
          </View>

          <Text style={styles.confirmationFootnote}>
            Puedes volver a este pedido desde Mis pedidos cuando lo necesites.
          </Text>
        </View>
      ) : (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogMuted}>
            La compra fue exitosa. Revisa el historial para ver el detalle del
            pedido.
          </Text>
        </View>
      )}

      {order ? (
        <Pressable
          style={styles.primaryButton}
          onPress={() => onOpenOrder(order.id)}
        >
          <Text style={styles.primaryButtonText}>Ver detalle e historial</Text>
        </Pressable>
      ) : null}

      <Pressable style={styles.primaryButton} onPress={onGoOrders}>
        <Text style={styles.primaryButtonText}>Mis pedidos</Text>
      </Pressable>

      <Pressable style={styles.secondaryButton} onPress={onGoDashboard}>
        <Text style={styles.secondaryButtonText}>Volver al dashboard</Text>
      </Pressable>
    </ScrollView>
  );
};

const OrdersScreen = ({ orders, loading, onRefresh, onOpenOrder, onBack }) => (
  <ScrollView
    contentContainerStyle={[
      styles.catalogContainer,
      styles.scrollContentSafeBottom,
    ]}
  >
    <View style={styles.catalogHeaderRow}>
      <View style={styles.catalogHeaderCopy}>
        <Text style={styles.formTitle}>Mis pedidos</Text>
        <Text style={styles.formSubtitle}>
          Revisa tu historial y el estado de cada entrega.
        </Text>
      </View>
      <Pressable style={styles.headerBackShortcut} onPress={onRefresh}>
        {loading ? (
          <ActivityIndicator color="#9fe3d8" />
        ) : (
          <MaterialCommunityIcons name="refresh" size={22} color="#9fe3d8" />
        )}
      </Pressable>
    </View>

    {!loading && orders.length === 0 ? (
      <View style={styles.catalogStatusBox}>
        <MaterialCommunityIcons
          name="clipboard-text-outline"
          size={42}
          color="#9fe3d8"
        />
        <Text style={styles.catalogMuted}>Aun no tienes pedidos.</Text>
      </View>
    ) : null}

    {orders.map((order) => (
      <Pressable
        key={order.id}
        style={styles.orderCard}
        onPress={() => onOpenOrder(order.id)}
      >
        <View style={styles.orderCardHeader}>
          <Text style={styles.orderNumber}>{order.orderNumber}</Text>
          <View style={styles.orderStatusPill}>
            <Text style={styles.orderStatusText}>{order.statusLabel}</Text>
          </View>
        </View>
        <Text style={styles.orderMeta}>
          Confirmado: {formatDateTime(order.confirmedAt)}
        </Text>
        <Text style={styles.orderMeta}>
          Entrega estimada: {formatDateTime(order.estimatedDeliveryAt)}
        </Text>
        <Text style={styles.orderMeta}>
          {order.itemCount} items -{" "}
          {formatPrice(order.totals?.total || 0, order.totals?.currency)}
        </Text>
      </Pressable>
    ))}

    <Pressable
      style={[styles.secondaryButton, styles.backActionButton]}
      onPress={onBack}
    >
      <Text style={styles.secondaryButtonText}>Volver al dashboard</Text>
    </Pressable>
  </ScrollView>
);

const getDeliveryOriginNames = (order) => [
  ...new Set(
    (order?.items || [])
      .map((item) => item.vendorName)
      .filter((vendorName) => Boolean(vendorName)),
  ),
];

const getDeliveryOriginLabel = (order) => {
  const vendors = getDeliveryOriginNames(order);
  const pickupVendorName =
    order?.pickup?.vendorName || order?.liveTracking?.pickupVendorName;

  if (vendors.length === 0) {
    return pickupVendorName || "Comercio por confirmar";
  }

  if (vendors.length === 1) return vendors[0];
  return "Varios comercios";
};

const getDeliveryShortAddress = (order) =>
  String(order?.deliveryAddress || "Direccion pendiente").split(",")[0];

const getDeliveryPickupAddress = (order) =>
  order?.pickup?.address || order?.liveTracking?.pickupAddress || "";

const getDeliveryPickupShortAddress = (order) =>
  String(getDeliveryPickupAddress(order) || "Retiro pendiente").split(",")[0];

const getDeliveryTime = (dateValue) => {
  if (!dateValue) return "--:--";

  try {
    return new Intl.DateTimeFormat("es-CL", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(dateValue));
  } catch (_error) {
    return "--:--";
  }
};

const DeliveryAvailableCard = ({ order, onPress }) => (
  <Pressable style={styles.deliveryAvailableCard} onPress={onPress}>
    <View style={styles.deliveryAvailableTop}>
      <Text style={styles.deliveryOrderCode}>{order.orderNumber}</Text>
      <Text style={styles.deliveryAvailableTime}>
        {getDeliveryTime(order.confirmedAt)}
      </Text>
    </View>
    <Text style={styles.deliveryOriginLine}>
      <MaterialCommunityIcons
        name="package-variant"
        size={12}
        color="#d7a06b"
      />{" "}
      {getDeliveryOriginLabel(order)}
    </Text>
    <Text style={styles.deliveryAddressLine}>
      <MaterialCommunityIcons
        name="storefront-outline"
        size={12}
        color="#9fe3d8"
      />{" "}
      {getDeliveryPickupShortAddress(order)}
    </Text>
    <Text style={styles.deliveryAddressLine}>
      <MaterialCommunityIcons name="map-marker" size={12} color="#ff4f7a" />{" "}
      {getDeliveryShortAddress(order)}
    </Text>
    <View style={styles.deliveryAvailableBottom}>
      <Text style={styles.deliveryCardStrong}>
        {order.itemCount || 0} items
      </Text>
      <Text style={styles.deliveryCardPrice}>
        {formatPrice(order.totals?.total || 0, order.totals?.currency || "CLP")}
      </Text>
    </View>
  </Pressable>
);

const DeliveryDetailSection = ({ title, children }) => (
  <View style={styles.deliveryDetailSection}>
    <Text style={styles.deliverySectionLabel}>{title}</Text>
    {children}
  </View>
);

const DeliveryDetailScreen = ({
  order,
  assigning,
  onAccept,
  onReject,
  onBack,
}) => {
  const items = order?.items || [];

  return (
    <ScrollView
      contentContainerStyle={[
        styles.deliveryScreenFrame,
        styles.scrollContentSafeBottom,
      ]}
    >
      <Pressable style={styles.deliveryBackLink} onPress={onBack}>
        <Text style={styles.deliveryBackText}>{"<"} Volver</Text>
      </Pressable>

      <View style={styles.deliveryDetailHero}>
        <View>
          <Text style={styles.deliveryHeroCode}>{order.orderNumber}</Text>
          <Text style={styles.deliveryHeroSub}>Precio por entrega:</Text>
          <Text style={styles.deliveryHeroSub}>Estado:</Text>
        </View>
        <View style={styles.deliveryHeroRight}>
          <Text style={styles.deliveryHeroPrice}>
            {formatPrice(
              order.totals?.deliveryFee || order.totals?.total || 0,
              order.totals?.currency || "CLP",
            )}
          </Text>
          <Text style={styles.deliveryHeroState}>
            {getOrderStatusText(order.status, order.statusLabel)}
          </Text>
        </View>
      </View>

      <DeliveryDetailSection title="Comercio">
        <Text style={styles.deliveryDetailPrimary}>
          {getDeliveryOriginLabel(order)}
        </Text>
        <Text style={styles.deliveryDetailMuted}>
          {getDeliveryPickupAddress(order) || "Retiro pendiente"}
        </Text>
        {order.pickup?.phone ? (
          <Text style={styles.deliveryDetailMuted}>
            <MaterialCommunityIcons name="phone" size={12} color="#9fe3d8" />{" "}
            {order.pickup.phone}
          </Text>
        ) : null}
      </DeliveryDetailSection>

      <DeliveryDetailSection title="Cliente">
        <Text style={styles.deliveryDetailPrimary}>
          {order.contact?.name || order.customer?.name || "Cliente"}
        </Text>
        <Text style={styles.deliveryDetailMuted}>
          <MaterialCommunityIcons name="phone" size={12} color="#ff4f7a" />{" "}
          {order.contact?.phone ||
            order.customer?.phone ||
            "Telefono pendiente"}
        </Text>
      </DeliveryDetailSection>

      <DeliveryDetailSection title="Direccion de entrega">
        <Text style={styles.deliveryDetailPrimary}>
          {getDeliveryShortAddress(order)}
        </Text>
        <Text style={styles.deliveryDetailMuted}>{order.deliveryAddress}</Text>
      </DeliveryDetailSection>

      <DeliveryDetailSection title={`Productos (${items.length} items)`}>
        {items.slice(0, 5).map((item) => (
          <Text key={item.id} style={styles.deliveryDetailProduct}>
            {item.quantity}x {item.productName}
          </Text>
        ))}
        {items.length > 5 ? (
          <Text style={styles.deliveryDetailMuted}>
            +{items.length - 5} productos mas
          </Text>
        ) : null}
      </DeliveryDetailSection>

      <View style={styles.deliveryActionRow}>
        <Pressable
          style={[
            styles.deliveryOutlineButton,
            assigning && styles.buttonDisabled,
          ]}
          disabled={assigning}
          onPress={onAccept}
        >
          {assigning ? (
            <ActivityIndicator color="#9fe3d8" />
          ) : (
            <Text style={styles.deliveryOutlineButtonText}>
              <MaterialCommunityIcons name="check" size={14} color="#ffffff" />{" "}
              Aceptar
            </Text>
          )}
        </Pressable>
        <Pressable style={styles.deliveryOutlineButton} onPress={onReject}>
          <Text style={styles.deliveryOutlineButtonText}>
            <MaterialCommunityIcons name="close" size={14} color="#ffffff" />{" "}
            Rechazar
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const DeliveryRouteVisualScreen = ({ order, onBack, onConfirm }) => {
  const driverLatitude = order.liveTracking?.latitude;
  const driverLongitude = order.liveTracking?.longitude;
  const storedPickupLatitude =
    typeof order.liveTracking?.pickupLatitude === "number"
      ? order.liveTracking.pickupLatitude
      : toCoordinateNumber(order.pickup?.latitude);
  const storedPickupLongitude =
    typeof order.liveTracking?.pickupLongitude === "number"
      ? order.liveTracking.pickupLongitude
      : toCoordinateNumber(order.pickup?.longitude);
  const pickupAddress =
    order.liveTracking?.pickupAddress || order.pickup?.address || "";
  const pickupVendorName =
    order.liveTracking?.pickupVendorName ||
    order.pickup?.vendorName ||
    "Comercio";
  const storedDestinationLatitude = order.liveTracking?.destinationLatitude;
  const storedDestinationLongitude = order.liveTracking?.destinationLongitude;
  const [resolvedPickup, setResolvedPickup] = useState(null);
  const [resolvedDestination, setResolvedDestination] = useState(null);
  const [pickupLookupLoading, setPickupLookupLoading] = useState(false);
  const [destinationLookupLoading, setDestinationLookupLoading] =
    useState(false);
  const pickupLatitude =
    typeof resolvedPickup?.destinationLatitude === "number"
      ? resolvedPickup.destinationLatitude
      : storedPickupLatitude;
  const pickupLongitude =
    typeof resolvedPickup?.destinationLongitude === "number"
      ? resolvedPickup.destinationLongitude
      : storedPickupLongitude;
  const destinationLatitude =
    typeof storedDestinationLatitude === "number"
      ? storedDestinationLatitude
      : resolvedDestination?.destinationLatitude;
  const destinationLongitude =
    typeof storedDestinationLongitude === "number"
      ? storedDestinationLongitude
      : resolvedDestination?.destinationLongitude;

  const hasDriverLocation =
    typeof driverLatitude === "number" && typeof driverLongitude === "number";
  const hasPickupLocation =
    typeof pickupLatitude === "number" &&
    typeof pickupLongitude === "number";

  const hasStoredDestinationLocation =
    typeof storedDestinationLatitude === "number" &&
    typeof storedDestinationLongitude === "number";

  const hasDestinationLocation =
    typeof destinationLatitude === "number" &&
    typeof destinationLongitude === "number";
  const [streetRoute, setStreetRoute] = useState([]);
  const routeStartLatitude = hasPickupLocation
    ? pickupLatitude
    : driverLatitude;
  const routeStartLongitude = hasPickupLocation
    ? pickupLongitude
    : driverLongitude;
  const hasRouteStartLocation =
    typeof routeStartLatitude === "number" &&
    typeof routeStartLongitude === "number";
  const localDistanceKm =
    hasRouteStartLocation && hasDestinationLocation
      ? calculateRouteDistanceKm({
          fromLatitude: routeStartLatitude,
          fromLongitude: routeStartLongitude,
          toLatitude: destinationLatitude,
          toLongitude: destinationLongitude,
        })
      : null;
  const routeDistanceText =
    typeof localDistanceKm === "number"
      ? `${localDistanceKm.toFixed(1)} km`
      : order.liveTracking?.distanceText || null;
  const routeEtaText =
    typeof localDistanceKm === "number"
      ? `${Math.max(3, Math.ceil(localDistanceKm * 4))} min - ${localDistanceKm.toFixed(1)} km`
      : order.liveTracking?.etaText || null;

  useEffect(() => {
    let mounted = true;

    setResolvedPickup(null);

    if (!pickupAddress) {
      setPickupLookupLoading(false);
      return undefined;
    }

    const resolvePickup = async () => {
      setPickupLookupLoading(true);

      try {
        const pickup = await geocodeDeliveryAddress(pickupAddress);

        if (
          mounted &&
          typeof pickup.destinationLatitude === "number" &&
          typeof pickup.destinationLongitude === "number"
        ) {
          setResolvedPickup(pickup);
        }
      } catch (_error) {
        if (mounted) {
          setResolvedPickup(null);
        }
      } finally {
        if (mounted) {
          setPickupLookupLoading(false);
        }
      }
    };

    resolvePickup();

    return () => {
      mounted = false;
    };
  }, [order.id, pickupAddress, storedPickupLatitude, storedPickupLongitude]);

  useEffect(() => {
    let mounted = true;

    setResolvedDestination(null);

    if (hasStoredDestinationLocation || !order.deliveryAddress) {
      setDestinationLookupLoading(false);
      return undefined;
    }

    const resolveDestination = async () => {
      setDestinationLookupLoading(true);

      try {
        const destination = await geocodeDeliveryAddress(order.deliveryAddress);

        if (
          mounted &&
          typeof destination.destinationLatitude === "number" &&
          typeof destination.destinationLongitude === "number"
        ) {
          setResolvedDestination(destination);
        }
      } catch (_error) {
        if (mounted) {
          setResolvedDestination(null);
        }
      } finally {
        if (mounted) {
          setDestinationLookupLoading(false);
        }
      }
    };

    resolveDestination();

    return () => {
      mounted = false;
    };
  }, [
    order.id,
    order.deliveryAddress,
    hasStoredDestinationLocation,
    storedDestinationLatitude,
    storedDestinationLongitude,
  ]);

  useEffect(() => {
    let mounted = true;

    const loadRoute = async () => {
      if (!hasRouteStartLocation || !hasDestinationLocation) {
        setStreetRoute([]);
        return;
      }

      try {
        const route = await fetchStreetRoute({
          driverLatitude: routeStartLatitude,
          driverLongitude: routeStartLongitude,
          destinationLatitude,
          destinationLongitude,
        });

        if (mounted) {
          setStreetRoute(route);
        }
      } catch (_error) {
        if (mounted) {
          setStreetRoute([]);
        }
      }
    };

    loadRoute();

    return () => {
      mounted = false;
    };
  }, [
    routeStartLatitude,
    routeStartLongitude,
    destinationLatitude,
    destinationLongitude,
    hasRouteStartLocation,
    hasDestinationLocation,
  ]);

  const mapRegion =
    hasRouteStartLocation && hasDestinationLocation
      ? {
          latitude: (routeStartLatitude + destinationLatitude) / 2,
          longitude: (routeStartLongitude + destinationLongitude) / 2,
          latitudeDelta: Math.max(
            Math.abs(routeStartLatitude - destinationLatitude) * 2.5,
            0.02,
          ),
          longitudeDelta: Math.max(
            Math.abs(routeStartLongitude - destinationLongitude) * 2.5,
            0.02,
          ),
        }
      : {
          latitude:
            routeStartLatitude || driverLatitude || destinationLatitude || -23.650927,
          longitude:
            routeStartLongitude ||
            driverLongitude ||
            destinationLongitude ||
            -70.397502,
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.deliveryScreenFrame,
        styles.scrollContentSafeBottom,
      ]}
    >
      <Pressable style={styles.deliveryBackLink} onPress={onBack}>
        <Text style={styles.deliveryBackText}>{"<"} Volver</Text>
      </Pressable>

      <View style={styles.deliveryRouteBadge}>
        <Text style={styles.deliveryRouteBadgeText}>
          EN CAMINO -&gt; {order.orderNumber}
        </Text>
      </View>

      <View style={styles.deliveryRealMapBox}>
        <MapView style={styles.deliveryRealMap} region={mapRegion}>
          {hasDriverLocation ? (
            <Marker
              coordinate={{
                latitude: driverLatitude,
                longitude: driverLongitude,
              }}
              title="Repartidor"
              description="Ubicacion actual"
            />
          ) : null}

          {hasPickupLocation ? (
            <Marker
              coordinate={{
                latitude: pickupLatitude,
                longitude: pickupLongitude,
              }}
              title={pickupVendorName}
              description={pickupAddress || "Punto de retiro"}
            />
          ) : null}

          {hasDestinationLocation ? (
            <Marker
              coordinate={{
                latitude: destinationLatitude,
                longitude: destinationLongitude,
              }}
              title="Destino"
              description={
                order.liveTracking?.destinationSector ||
                resolvedDestination?.destinationSector ||
                order.deliveryAddress
              }
            />
          ) : null}

          {hasRouteStartLocation && hasDestinationLocation ? (
            <Polyline
              coordinates={
                streetRoute.length > 0
                  ? streetRoute
                  : [
                      {
                        latitude: routeStartLatitude,
                        longitude: routeStartLongitude,
                      },
                      {
                        latitude: destinationLatitude,
                        longitude: destinationLongitude,
                      },
                    ]
              }
              strokeWidth={4}
              strokeColor="#00d9d9"
            />
          ) : null}
        </MapView>

        <View style={styles.deliveryRouteEta}>
          <Text style={styles.deliveryRouteEtaText}>
            {routeEtaText ||
              (pickupLookupLoading
                ? "Buscando retiro..."
                : destinationLookupLoading
                ? "Buscando destino..."
                : "Ruta en seguimiento")}
          </Text>
        </View>
      </View>

      <View style={styles.deliveryRouteInfo}>
        <View style={styles.deliveryRouteInfoRow}>
          <Text style={styles.deliveryRouteLabel}>Retiro:</Text>
          <Text style={styles.deliveryRouteValue}>
            {pickupAddress || pickupVendorName}
          </Text>
        </View>

        <View style={styles.deliveryRouteInfoRow}>
          <Text style={styles.deliveryRouteLabel}>Destino:</Text>
          <Text style={styles.deliveryRouteValue}>
            {getDeliveryShortAddress(order)}
          </Text>
        </View>

        <View style={styles.deliveryRouteInfoRow}>
          <Text style={styles.deliveryRouteLabel}>Cliente:</Text>
          <Text style={styles.deliveryRouteValue}>
            {order.contact?.name || order.customer?.name || "Cliente"}
          </Text>
        </View>

        <View style={styles.deliveryRouteInfoRow}>
          <Text style={styles.deliveryRouteLabel}>Distancia:</Text>
          <Text style={styles.deliveryRouteValue}>
            {routeDistanceText ||
              (pickupLookupLoading || destinationLookupLoading
                ? "Buscando..."
                : "Calculando...")}
          </Text>
        </View>

        <View style={styles.deliveryRouteInfoRow}>
          <Text style={styles.deliveryRouteLabel}>Ubicacion GPS:</Text>
          <Text style={styles.deliveryRouteValue}>
            {hasDriverLocation
              ? `${driverLatitude.toFixed(6)}, ${driverLongitude.toFixed(6)}`
              : "Esperando GPS..."}
          </Text>
        </View>
      </View>

      <Pressable style={styles.deliveryOutlineButtonWide} onPress={onConfirm}>
        <Text style={styles.deliveryOutlineButtonText}>Confirmar entrega</Text>
      </Pressable>
    </ScrollView>
  );
};

const DeliveryConfirmVisualScreen = ({
  order,
  confirming,
  onBack,
  onRoute,
  onConfirmDelivery,
}) => (
  <ScrollView
    contentContainerStyle={[
      styles.deliveryScreenFrame,
      styles.scrollContentSafeBottom,
    ]}
  >
    <View style={styles.deliveryConfirmHero}>
      <MaterialCommunityIcons name="check" size={54} color="#ffffff" />
      <Text style={styles.deliveryConfirmText}>
        Confirma que completaste la entrega de
      </Text>
      <Text style={styles.deliveryConfirmCode}>{order.orderNumber}</Text>
      <Text style={styles.deliveryConfirmMuted}>
        en {getDeliveryShortAddress(order)}
      </Text>
    </View>

    <View style={styles.deliveryValidationCard}>
      <Text style={styles.deliverySectionLabel}>Validacion</Text>
      <Text style={styles.deliveryValidationLine}>OK Pedido asignado a ti</Text>
      <Text style={styles.deliveryValidationLine}>OK GPS ubicado en zona</Text>
      <Text style={styles.deliveryValidationLine}>
        OK Cliente confirmo recepcion
      </Text>
      <Text style={styles.deliveryValidationState}>
        Estado: Listo para confirmar
      </Text>
    </View>

    <Pressable
      style={[
        styles.deliveryOutlineButtonWide,
        confirming && styles.buttonDisabled,
      ]}
      disabled={confirming}
      onPress={onConfirmDelivery}
    >
      {confirming ? (
        <ActivityIndicator color="#9fe3d8" />
      ) : (
        <Text style={styles.deliveryOutlineButtonText}>Confirmar entrega</Text>
      )}
    </Pressable>

    <Pressable style={styles.deliveryOutlineButtonWide} onPress={onRoute}>
      <Text style={styles.deliveryOutlineButtonText}>Volver a ruta</Text>
    </Pressable>

    <Pressable style={styles.deliveryBackLink} onPress={onBack}>
      <Text style={styles.deliveryBackText}>{"<"} Volver a pedidos</Text>
    </Pressable>
  </ScrollView>
);

const DeliveryDashboardScreen = ({ session, onLogout }) => {
  const [driver, setDriver] = useState(null);
  const [activeOrder, setActiveOrder] = useState(null);
  const [availableOrders, setAvailableOrders] = useState([]);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [deliveryView, setDeliveryView] = useState("list");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [assigningOrderId, setAssigningOrderId] = useState(null);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);

  const deliverySocketRef = useRef(null);
  const locationIntervalRef = useRef(null);
  const [gpsMessage, setGpsMessage] = useState("");

  const isDriverUser = session?.user?.role === "REPARTIDOR";
  const canTakeOrders = driver?.isAvailable && !activeOrder;
  const earningsToday = historyOrders.reduce(
    (total, order) => total + Number(order.totals?.deliveryFee || 0),
    0,
  );

  const stopLocationStreaming = () => {
    if (locationIntervalRef.current) {
      clearInterval(locationIntervalRef.current);
      locationIntervalRef.current = null;
    }

    if (deliverySocketRef.current) {
      deliverySocketRef.current.disconnect();
      deliverySocketRef.current = null;
    }

    setGpsMessage("");
  };

  const connectDeliverySocket = (orderId) => {
    if (!orderId) return null;

    if (deliverySocketRef.current?.connected) {
      deliverySocketRef.current.emit("order:join", { orderId });
      return deliverySocketRef.current;
    }

    const socket = io(SOCKET_BASE_URL, {
      transports: ["websocket"],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    socket.on("connect", () => {
      socket.emit("order:join", { orderId });
    });

    socket.on("connect_error", () => {
      setGpsMessage("No se pudo conectar al seguimiento en tiempo real.");
    });

    socket.on("disconnect", () => {
      setGpsMessage("Seguimiento desconectado. Intentando reconectar...");
    });

    deliverySocketRef.current = socket;

    return socket;
  };

  const sendCurrentDriverLocation = async (order) => {
    if (!session?.user?.id || !order?.id) return;

    if (order.status !== "EN_CAMINO") {
      return;
    }

    try {
      const permissionResult =
        await Location.requestForegroundPermissionsAsync();

      if (permissionResult.status !== "granted") {
        setGpsMessage("Permiso de ubicacion denegado.");
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const latitude = Number(position?.coords?.latitude);
      const longitude = Number(position?.coords?.longitude);

      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        setGpsMessage("GPS invalido. No se envio ubicacion.");
        return;
      }

      const payload = {
        userId: session.user.id,
        orderId: order.id,
        latitude,
        longitude,
        sector: "Ubicacion GPS actual",
      };

      const socket = connectDeliverySocket(order.id);

      if (socket?.connected) {
        socket.emit("driver:location:update", payload, (response) => {
          if (!response?.ok) {
            setGpsMessage(
              response?.error?.message || "No se pudo enviar ubicacion.",
            );
            return;
          }

          setGpsMessage("Ubicacion enviada correctamente.");
        });

        return;
      }

      await callApi({
        endpoint: `/deliveries/orders/${order.id}/location`,
        method: "PATCH",
        token: session?.accessToken,
        body: payload,
      });

      setGpsMessage("Ubicacion enviada correctamente.");
    } catch (error) {
      setGpsMessage(
        error.message || "No se pudo obtener la ubicacion GPS actual.",
      );
    }
  };

  const startLocationStreaming = async (order) => {
    if (!order?.id || order.status !== "EN_CAMINO") return;

    stopLocationStreaming();
    connectDeliverySocket(order.id);

    await sendCurrentDriverLocation(order);

    locationIntervalRef.current = setInterval(() => {
      sendCurrentDriverLocation(order);
    }, LOCATION_SEND_INTERVAL_MS);
  };

  const loadDeliveryData = async () => {
    if (!session?.user?.id || !isDriverUser) return;

    setLoading(true);
    setErrorMessage("");

    try {
      const userQuery = encodeURIComponent(session.user.id);
      const [dashboardData, availableData, historyData] = await Promise.all([
        callApi({
          endpoint: `/deliveries/me?userId=${userQuery}`,
          method: "GET",
          token: session?.accessToken,
        }),
        callApi({
          endpoint: `/deliveries/available-orders?userId=${userQuery}`,
          method: "GET",
          token: session?.accessToken,
        }),
        callApi({
          endpoint: `/deliveries/history?userId=${userQuery}`,
          method: "GET",
          token: session?.accessToken,
        }),
      ]);

      const nextActiveOrder =
        dashboardData?.activeOrder || availableData?.activeOrder || null;
      setDriver(dashboardData?.driver || availableData?.driver || null);
      setActiveOrder(nextActiveOrder);
      setAvailableOrders(availableData?.orders || []);
      setHistoryOrders(historyData?.orders || []);

      if (nextActiveOrder && deliveryView === "list") {
        setSelectedOrder(nextActiveOrder);
      }
    } catch (error) {
      setErrorMessage(
        error.message || "No se pudo cargar la gestion de entregas.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDeliveryData();
  }, [session?.user?.id, isDriverUser]);

  useEffect(() => {
    if (!isDriverUser || deliveryView !== "list") return undefined;

    const intervalId = setInterval(() => {
      loadDeliveryData();
    }, 12000);

    return () => clearInterval(intervalId);
  }, [isDriverUser, deliveryView, session?.user?.id]);

  useEffect(() => {
    const currentOrder = activeOrder || selectedOrder;

    if (!isDriverUser || !currentOrder || currentOrder.status !== "EN_CAMINO") {
      stopLocationStreaming();
      return undefined;
    }

    startLocationStreaming(currentOrder);

    return () => {
      stopLocationStreaming();
    };
  }, [
    isDriverUser,
    activeOrder?.id,
    activeOrder?.status,
    selectedOrder?.id,
    selectedOrder?.status,
    session?.user?.id,
  ]);

  const updateAvailability = async (nextValue) => {
    if (!session?.user?.id || savingAvailability) return;

    setSavingAvailability(true);
    setErrorMessage("");

    try {
      const data = await callApi({
        endpoint: "/deliveries/availability",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session.user.id,
          isAvailable: nextValue,
        },
      });

      setDriver(data?.driver || null);
      setActiveOrder(data?.activeOrder || activeOrder);
      await loadDeliveryData();
    } catch (error) {
      Alert.alert(
        "Disponibilidad",
        error.message || "No se pudo actualizar la disponibilidad.",
      );
    } finally {
      setSavingAvailability(false);
    }
  };

  const assignOrder = async (orderId) => {
    if (!session?.user?.id || assigningOrderId) return;

    setAssigningOrderId(orderId);
    setErrorMessage("");

    try {
      const data = await callApi({
        endpoint: `/deliveries/orders/${orderId}/assign`,
        method: "POST",
        token: session?.accessToken,
        body: {
          userId: session.user.id,
        },
      });

      const nextOrder = data?.order || null;
      setActiveOrder(nextOrder);
      setSelectedOrder(nextOrder);
      setDeliveryView("list");
      setAvailableOrders((current) =>
        current.filter((order) => order.id !== orderId),
      );
      await loadDeliveryData();
    } catch (error) {
      Alert.alert(
        "Pedido",
        error.message ||
          "No se pudo tomar el pedido. Puede haber sido tomado por otro repartidor.",
      );
      setDeliveryView("list");
      await loadDeliveryData();
    } finally {
      setAssigningOrderId(null);
    }
  };

  const openDetail = (order) => {
    setSelectedOrder(order);
    setDeliveryView("detail");
  };

  const openRoute = (order = activeOrder || selectedOrder) => {
    if (!order) return;
    setSelectedOrder(order);
    setDeliveryView("route");
  };

  const markOrderOnWay = async (order = selectedOrder || activeOrder) => {
    if (!session?.user?.id || !order?.id) return;

    try {
      const data = await callApi({
        endpoint: `/deliveries/orders/${order.id}/status`,
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session.user.id,
          status: "EN_CAMINO",
        },
      });

      const updatedOrder = data?.order || { ...order, status: "EN_CAMINO" };

      setActiveOrder(updatedOrder);
      setSelectedOrder(updatedOrder);
      setDeliveryView("route");
    } catch (error) {
      Alert.alert(
        "Pedido",
        error.message || "No se pudo marcar como en camino.",
      );
    }
  };

  const confirmDelivery = async (order = selectedOrder || activeOrder) => {
    if (!session?.user?.id || !order?.id || confirmingDelivery) return;

    Alert.alert(
      "Confirmar entrega",
      `Confirmas que entregaste el pedido ${order.orderNumber}?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Confirmar",
          onPress: async () => {
            setConfirmingDelivery(true);
            setErrorMessage("");

            try {
              await callApi({
                endpoint: `/deliveries/orders/${order.id}/deliver`,
                method: "PATCH",
                token: session?.accessToken,
                body: {
                  userId: session.user.id,
                },
              });
              stopLocationStreaming();
              setActiveOrder(null);
              setSelectedOrder(null);
              setDeliveryView("list");

              await loadDeliveryData();

              Alert.alert(
                "Entrega registrada",
                "El pedido fue marcado como entregado correctamente.",
              );
            } catch (error) {
              Alert.alert(
                "Entrega",
                error.message || "No se pudo confirmar la entrega.",
              );
            } finally {
              setConfirmingDelivery(false);
            }
          },
        },
      ],
    );
  };

  if (!isDriverUser) {
    return (
      <ScrollView
        contentContainerStyle={[
          styles.catalogContainer,
          styles.scrollContentSafeBottom,
        ]}
      >
        <Text style={styles.formTitle}>Gestion de entregas</Text>
        <View style={styles.catalogStatusBox}>
          <MaterialCommunityIcons
            name="truck-delivery-outline"
            size={42}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>
            Esta vista esta disponible para usuarios repartidores.
          </Text>
        </View>
      </ScrollView>
    );
  }

  if (deliveryView === "detail" && selectedOrder) {
    return (
      <DeliveryDetailScreen
        order={selectedOrder}
        assigning={assigningOrderId === selectedOrder.id}
        onAccept={() => assignOrder(selectedOrder.id)}
        onReject={() => {
          setSelectedOrder(null);
          setDeliveryView("list");
        }}
        onBack={() => setDeliveryView("list")}
      />
    );
  }

  if (deliveryView === "route" && (selectedOrder || activeOrder)) {
    const routeOrder = selectedOrder || activeOrder;
    return (
      <DeliveryRouteVisualScreen
        order={routeOrder}
        onBack={() => setDeliveryView("list")}
        onConfirm={() => setDeliveryView("confirm")}
      />
    );
  }

  if (deliveryView === "confirm" && (selectedOrder || activeOrder)) {
    const confirmOrder = selectedOrder || activeOrder;
    return (
      <DeliveryConfirmVisualScreen
        order={confirmOrder}
        confirming={confirmingDelivery}
        onBack={() => setDeliveryView("list")}
        onRoute={() => setDeliveryView("route")}
        onConfirmDelivery={() => confirmDelivery(confirmOrder)}
      />
    );
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.deliveryScreenFrame,
        styles.scrollContentSafeBottom,
      ]}
    >
      {gpsMessage ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogMuted}>{gpsMessage}</Text>
        </View>
      ) : null}

      <View style={styles.deliveryProfileCard}>
        <View>
          <Text style={styles.deliveryDriverName}>
            {session?.user?.name || "Repartidor"}
          </Text>
          <Text style={styles.deliveryDriverStatus}>
            {driver?.isAvailable ? "Disponible para entregas" : "No disponible"}
          </Text>
        </View>
        {savingAvailability ? (
          <ActivityIndicator color="#9fe3d8" />
        ) : (
          <ToggleSwitch
            value={Boolean(driver?.isAvailable)}
            onValueChange={updateAvailability}
          />
        )}
      </View>

      <View style={styles.deliveryEarningsCard}>
        <Text style={styles.deliveryEarningsLabel}>Ganancias hoy</Text>
        <Text style={styles.deliveryEarningsValue}>
          {formatPrice(earningsToday, "CLP")}
        </Text>
        <Text style={styles.deliveryEarningsSub}>
          {historyOrders.length} entregas completadas
        </Text>
      </View>

      {activeOrder ? (
        <View style={styles.deliveryActiveCard}>
          <Pressable onPress={() => openRoute(activeOrder)}>
            <Text style={styles.deliverySectionTitle}>Pedido activo</Text>
            <Text style={styles.deliveryOrderCode}>
              {activeOrder.orderNumber}
            </Text>
            <Text style={styles.deliveryAddressLine}>
              Retiro: {getDeliveryPickupShortAddress(activeOrder)}
            </Text>
            <Text style={styles.deliveryAddressLine}>
              Destino: {getDeliveryShortAddress(activeOrder)}
            </Text>
            <Text style={styles.deliveryCardStrong}>Ver ruta visual</Text>
          </Pressable>

          {activeOrder?.status === "DESPACHADO" && (
            <Pressable
              style={styles.deliveryOutlineButtonWide}
              onPress={() => markOrderOnWay(activeOrder)}
            >
              <Text style={styles.deliveryOutlineButtonText}>En camino</Text>
            </Pressable>
          )}

          {activeOrder?.status === "EN_CAMINO" && (
            <Pressable
              style={styles.deliveryOutlineButtonWide}
              onPress={() => setDeliveryView("confirm")}
            >
              <Text style={styles.deliveryOutlineButtonText}>
                Confirmar entrega
              </Text>
            </Pressable>
          )}
        </View>
      ) : null}

      <Text style={styles.deliveryListTitle}>Pedidos disponibles</Text>

      {errorMessage ? (
        <View style={styles.deliveryEmptyCard}>
          <Text style={styles.catalogErrorText}>{errorMessage}</Text>
          <Pressable style={styles.secondaryButton} onPress={loadDeliveryData}>
            <Text style={styles.secondaryButtonText}>Reintentar</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.deliveryEmptyCard}>
          <ActivityIndicator color="#20b2aa" />
          <Text style={styles.catalogMuted}>Cargando pedidos...</Text>
        </View>
      ) : null}

      {!loading && !driver?.isAvailable ? (
        <View style={styles.deliveryEmptyCard}>
          <MaterialCommunityIcons
            name="pause-circle-outline"
            size={38}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>
            Activa tu disponibilidad para ver pedidos.
          </Text>
        </View>
      ) : null}

      {!loading && canTakeOrders && availableOrders.length === 0 ? (
        <View style={styles.deliveryEmptyCard}>
          <MaterialCommunityIcons
            name="clipboard-text-outline"
            size={38}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>No hay pedidos disponibles.</Text>
        </View>
      ) : null}

      {!loading && canTakeOrders
        ? availableOrders.map((order) => (
            <DeliveryAvailableCard
              key={order.id}
              order={order}
              onPress={() => openDetail(order)}
            />
          ))
        : null}

      <Pressable style={styles.profileLogoutButton} onPress={onLogout}>
        <Text style={styles.profileLogoutText}>Cerrar sesion</Text>
      </Pressable>
    </ScrollView>
  );
};

const TrackingMapPreview = ({ tracking, statusLabel }) => {
  const progress = Math.max(
    0,
    Math.min(Number(tracking?.routeProgress || 0), 100),
  );
  const hasLocation =
    typeof tracking?.latitude === "number" &&
    typeof tracking?.longitude === "number";
  const driverLeft = `${Math.max(10, Math.min(progress, 84))}%`;

  return (
    <View style={styles.liveTrackingCard}>
      <View style={styles.liveTrackingHeader}>
        <View>
          <Text style={styles.sectionTitle}>Ubicacion del repartidor</Text>
          <Text style={styles.orderMeta}>
            {tracking?.city || "Antofagasta"} - {statusLabel || "Estado actual"}
          </Text>
        </View>
        <View
          style={[
            styles.liveBadge,
            !tracking?.available && styles.liveBadgeMuted,
          ]}
        >
          <Text style={styles.liveBadgeText}>
            {tracking?.available ? "En vivo" : "Ultimo estado"}
          </Text>
        </View>
      </View>

      <View style={styles.simulatedMap}>
        <View style={styles.mapRouteLine} />
        <View style={[styles.mapRouteProgress, { width: `${progress}%` }]} />
        <View style={styles.mapOriginPin}>
          <MaterialCommunityIcons name="warehouse" size={18} color="#0b1f29" />
        </View>
        <View style={[styles.mapDriverPin, { left: driverLeft }]}>
          <MaterialCommunityIcons name="bike-fast" size={24} color="#0b1f29" />
        </View>
        <View style={styles.mapDestinationPin}>
          <MaterialCommunityIcons
            name="home-map-marker"
            size={18}
            color="#0b1f29"
          />
        </View>
        <Text style={styles.mapSectorLabel}>
          {tracking?.sector || "Sin ubicacion disponible"}
        </Text>
      </View>

      <View style={styles.liveTrackingGrid}>
        <View style={styles.liveMetric}>
          <Text style={styles.cartTotalLabel}>Sector</Text>
          <Text style={styles.liveMetricValue}>
            {tracking?.sector || "No disponible"}
          </Text>
        </View>
        <View style={styles.liveMetric}>
          <Text style={styles.cartTotalLabel}>Progreso</Text>
          <Text style={styles.liveMetricValue}>{progress}%</Text>
        </View>
      </View>

      {hasLocation ? (
        <Text style={styles.orderMeta}>
          Coordenadas: {tracking.latitude.toFixed(6)},{" "}
          {tracking.longitude.toFixed(6)}
        </Text>
      ) : null}
      <Text style={styles.orderMeta}>
        Ultima actualizacion: {formatDateTime(tracking?.updatedAt)}
      </Text>
      <Text style={styles.trackingMessage}>
        {tracking?.message ||
          "Seguimiento en tiempo real no disponible. Mostrando ultimo estado valido."}
      </Text>
    </View>
  );
};

const OrderDetailScreen = ({ session, orderId, onBack }) => {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const applyTrackingUpdate = (trackingPayload) => {
    if (!trackingPayload) return;

    setOrder((currentOrder) => {
      if (!currentOrder) return currentOrder;

      return {
        ...currentOrder,
        status: trackingPayload.status,
        statusLabel: trackingPayload.statusLabel,
        tracking: trackingPayload.steps || currentOrder.tracking,
        liveTracking: trackingPayload.liveTracking || currentOrder.liveTracking,
        statusHistory:
          trackingPayload.statusHistory || currentOrder.statusHistory,
      };
    });
  };

  const loadOrder = async () => {
    if (!session?.user?.id || !orderId) return;

    setLoading(true);
    setErrorMessage("");

    try {
      const data = await callApi({
        endpoint: `/orders/${orderId}?userId=${encodeURIComponent(
          session.user.id,
        )}`,
        method: "GET",
        token: session?.accessToken,
      });

      setOrder(data?.order || null);
    } catch (error) {
      setErrorMessage(error.message || "No se pudo cargar el pedido.");
    } finally {
      setLoading(false);
    }
  };

  const loadTracking = async ({ silent = false } = {}) => {
    if (!session?.user?.id || !orderId) return;

    if (!silent) {
      setLoading(true);
    }

    try {
      const data = await callApi({
        endpoint: `/orders/${orderId}/tracking?userId=${encodeURIComponent(
          session.user.id,
        )}`,
        method: "GET",
        token: session?.accessToken,
      });

      applyTrackingUpdate(data?.tracking);
      setErrorMessage("");
    } catch (error) {
      if (!silent) {
        setErrorMessage(error.message || "No se pudo cargar el seguimiento.");
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  };
  const canCancelOrder = Boolean(
    order &&
    order.status !== "ENTREGADO" &&
    order.status !== "CANCELADO" &&
    !cancelling,
  );

  const cancelOrder = () => {
    if (!order?.id || !session?.user?.id || !canCancelOrder) return;

    Alert.alert(
      "Cancelar pedido",
      "Seguro que deseas cancelar este pedido? Esta accion quedara registrada en el historial.",
      [
        {
          text: "No",
          style: "cancel",
        },
        {
          text: "Si, cancelar",
          style: "destructive",
          onPress: async () => {
            setCancelling(true);

            try {
              const data = await callApi({
                endpoint: `/orders/${order.id}/status?userId=${encodeURIComponent(
                  session.user.id,
                )}`,
                method: "PATCH",
                token: session?.accessToken,
                body: {
                  status: "CANCELADO",
                  message:
                    "Pedido cancelado por el usuario desde la aplicacion.",
                },
              });

              setOrder(data?.order || null);

              Alert.alert(
                "Pedido cancelado",
                "El pedido fue cancelado correctamente.",
              );
            } catch (error) {
              Alert.alert(
                "No se pudo cancelar",
                error.message || "El pedido no pudo ser cancelado.",
              );
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  useEffect(() => {
    loadOrder();
  }, [orderId, session?.user?.id]);

  useEffect(() => {
    if (!session?.user?.id || !orderId) return undefined;

    const intervalId = setInterval(() => {
      loadTracking({ silent: true });
    }, 5000);

    return () => clearInterval(intervalId);
  }, [orderId, session?.user?.id]);

  useEffect(() => {
    if (!orderId) return undefined;

    const socket = io(SOCKET_BASE_URL, {
      transports: ["websocket"],
      reconnection: true,
    });

    socket.on("connect", () => {
      socket.emit("order:join", { orderId });
    });

    socket.on("driver:location", (payload) => {
      if (payload?.orderId !== orderId) return;

      setOrder((currentOrder) => {
        if (!currentOrder) return currentOrder;

        return {
          ...currentOrder,
          liveTracking: payload.location,
        };
      });
    });

    socket.on("order:status", (payload) => {
      if (payload?.orderId !== orderId) return;

      setOrder((currentOrder) => {
        if (!currentOrder) return currentOrder;

        return {
          ...currentOrder,
          ...(payload.order || {}),
          status:
            payload.status || payload.order?.status || currentOrder.status,
          statusLabel: payload.order?.statusLabel || currentOrder.statusLabel,
          liveTracking:
            payload.order?.liveTracking || currentOrder.liveTracking,
        };
      });
    });

    socket.on("tracking:stopped", (payload) => {
      if (payload?.orderId !== orderId) return;

      setOrder((currentOrder) => {
        if (!currentOrder) return currentOrder;

        return {
          ...currentOrder,
          liveTracking: {
            ...currentOrder.liveTracking,
            available: false,
            message: "Seguimiento finalizado.",
          },
        };
      });
    });

    return () => {
      socket.emit("order:leave", { orderId });
      socket.disconnect();
    };
  }, [orderId]);

  return (
    <ScrollView
      contentContainerStyle={[
        styles.catalogContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.catalogHeaderRow}>
        <View style={styles.catalogHeaderCopy}>
          <Text style={styles.formTitle}>Seguimiento</Text>
          <Text style={styles.formSubtitle}>
            Estado actual y resumen del pedido.
          </Text>
        </View>
        <Pressable
          style={styles.headerBackShortcut}
          onPress={() => loadTracking()}
        >
          {loading ? (
            <ActivityIndicator color="#9fe3d8" />
          ) : (
            <MaterialCommunityIcons name="refresh" size={22} color="#9fe3d8" />
          )}
        </Pressable>
      </View>

      {errorMessage ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogErrorText}>{errorMessage}</Text>
        </View>
      ) : null}

      {order ? (
        <>
          <View style={styles.orderCard}>
            <Text style={styles.orderNumber}>{order.orderNumber}</Text>
            <Text style={styles.orderMeta}>Estado: {order.statusLabel}</Text>
            {order.pickup?.address ? (
              <Text style={styles.orderMeta}>
                Retiro: {order.pickup.address}
              </Text>
            ) : null}
            <Text style={styles.orderMeta}>
              Direccion: {order.deliveryAddress}
            </Text>
            <Text style={styles.orderMeta}>
              Metodo de pago: {order.paymentMethodLabel}
            </Text>
            <Text style={styles.orderMeta}>
              Entrega estimada: {formatDateTime(order.estimatedDeliveryAt)}
            </Text>
            <Text style={styles.catalogProductPrice}>
              {formatPrice(order.totals?.total || 0, order.totals?.currency)}
            </Text>
          </View>
          {canCancelOrder ? (
            <Pressable
              style={[
                styles.secondaryButton,
                {
                  borderColor: "#ff6b8a",
                  marginTop: 12,
                  marginBottom: 12,
                },
                cancelling && styles.buttonDisabled,
              ]}
              onPress={cancelOrder}
              disabled={cancelling}
            >
              {cancelling ? (
                <ActivityIndicator color="#ffb6c1" />
              ) : (
                <Text
                  style={[styles.secondaryButtonText, { color: "#ffb6c1" }]}
                >
                  Cancelar pedido
                </Text>
              )}
            </Pressable>
          ) : null}
          <TrackingMapPreview
            tracking={order.liveTracking}
            statusLabel={order.statusLabel}
          />

          <Text style={styles.sectionTitle}>Estados del pedido</Text>
          {order.tracking?.map((step) => (
            <View
              key={step.status}
              style={[
                styles.trackingStep,
                step.current && styles.trackingStepCurrent,
              ]}
            >
              <MaterialCommunityIcons
                name={step.completed ? "check-circle" : "circle-outline"}
                size={22}
                color={step.completed ? "#9fe3d8" : "#6f8798"}
              />
              <View style={styles.trackingStepTextBox}>
                <Text style={styles.trackingStepTitle}>{step.label}</Text>
                <Text style={styles.orderMeta}>{step.description}</Text>
                {step.date ? (
                  <Text style={styles.orderMeta}>
                    {formatDateTime(step.date)}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}

          {order.statusHistory?.length ? (
            <>
              <Text style={styles.sectionTitle}>Historial del pedido</Text>
              {order.statusHistory.map((entry) => (
                <View key={entry.id} style={styles.orderHistoryRow}>
                  <MaterialCommunityIcons
                    name="history"
                    size={21}
                    color="#9fe3d8"
                  />
                  <View style={styles.orderHistoryCopy}>
                    <Text style={styles.trackingStepTitle}>
                      {getOrderStatusText(entry.status)}
                    </Text>
                    {entry.message ? (
                      <Text style={styles.orderMeta}>{entry.message}</Text>
                    ) : null}
                    <Text style={styles.orderMeta}>
                      {formatDateTime(entry.createdAt)}
                    </Text>
                  </View>
                </View>
              ))}
            </>
          ) : null}

          <Text style={styles.sectionTitle}>Productos</Text>
          {order.items?.map((item) => (
            <View key={item.id} style={styles.cartItemCard}>
              {item.imageUrl ? (
                <Image
                  source={{ uri: item.imageUrl }}
                  style={styles.cartImage}
                />
              ) : (
                <View style={[styles.cartImage, styles.catalogImageFallback]}>
                  <Text style={styles.catalogMuted}>Sin imagen</Text>
                </View>
              )}

              <View style={styles.cartItemBody}>
                <Text style={styles.cartItemName}>{item.name}</Text>
                <Text style={styles.catalogProductStock}>
                  Cantidad: {item.quantity}
                </Text>
                <Text style={styles.cartSubtotal}>
                  Subtotal:{" "}
                  {formatPrice(
                    item.subtotal?.amount || 0,
                    item.subtotal?.currency,
                  )}
                </Text>
              </View>
            </View>
          ))}
        </>
      ) : null}

      <Pressable
        style={[styles.secondaryButton, styles.backActionButton]}
        onPress={onBack}
      >
        <Text style={styles.secondaryButtonText}>Volver a mis pedidos</Text>
      </Pressable>
    </ScrollView>
  );
};

const ChangePasswordScreen = ({ session, onBack }) => {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const canSubmit = Boolean(
    currentPassword.trim() && newPassword.trim() && !saving,
  );

  const onSubmit = async () => {
    if (!canSubmit) return;

    setSaving(true);

    try {
      await callApi({
        endpoint: "/auth/change-password",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          email: session?.user?.email,
          currentPassword,
          newPassword,
        },
      });

      Alert.alert("Correcto", "Contrasena actualizada correctamente.");
      onBack();
    } catch (error) {
      Alert.alert("Error", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>Cambiar contrasena</Text>
      <Text style={styles.formSubtitle}>
        Ingresa tu contrasena actual y la nueva.
      </Text>

      <TextField
        label="Contrasena actual"
        value={currentPassword}
        onChangeText={setCurrentPassword}
        placeholder="********"
        secureTextEntry
        allowToggleVisibility
      />

      <TextField
        label="Nueva contrasena"
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="********"
        secureTextEntry
        allowToggleVisibility
      />

      <Pressable
        onPress={onSubmit}
        disabled={!canSubmit}
        style={[styles.primaryButton, !canSubmit && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Guardar</Text>
        )}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver</Text>
      </Pressable>
    </ScrollView>
  );
};

const ProfileScreen = ({ session, onBack, onUpdateSession }) => {
  const [name, setName] = useState(session?.user?.name || "");
  const [alias, setAlias] = useState(session?.user?.alias || "");
  const [photoUrl, setPhotoUrl] = useState(session?.user?.photoUrl || "");
  const [email, setEmail] = useState(session?.user?.email || "");
  const [selectedPhotoDataUri, setSelectedPhotoDataUri] = useState("");
  const [saving, setSaving] = useState(false);

  const pickImage = async () => {
    try {
      const permissionResult =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permissionResult.granted) {
        Alert.alert(
          "Permiso requerido",
          "Debes permitir acceso a la galeria para seleccionar una foto.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const selectedAsset = result.assets[0];
        const mimeType = selectedAsset.mimeType || "image/jpeg";
        const imageDataUri = selectedAsset.base64
          ? `data:${mimeType};base64,${selectedAsset.base64}`
          : "";

        setPhotoUrl(selectedAsset.uri);
        setSelectedPhotoDataUri(imageDataUri);

        if (!imageDataUri) {
          Alert.alert(
            "Aviso",
            "La imagen se puede previsualizar, pero no se pudo preparar para subirla.",
          );
        }
      }
    } catch (error) {
      Alert.alert("Error", "No se pudo seleccionar la imagen.");
    }
  };

  const onSubmit = async () => {
    const cleanName = name.trim();
    const cleanAlias = alias.trim();
    const cleanEmail = email.trim();

    if (!cleanName || cleanName.length < 1 || cleanName.length > 80) {
      Alert.alert("Error", "El nombre debe tener entre 1 y 80 caracteres.");
      return;
    }

    if (cleanAlias && !/^[A-Za-z0-9]{1,15}$/.test(cleanAlias)) {
      Alert.alert(
        "Error",
        "El alias debe tener maximo 15 caracteres, sin espacios y solo letras o numeros.",
      );
      return;
    }

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert("Error", "El correo no tiene un formato valido.");
      return;
    }

    let finalPhotoUrl = photoUrl.trim();
    const isRemotePhotoUrl =
      !finalPhotoUrl || /^https?:\/\//i.test(finalPhotoUrl);

    if (!selectedPhotoDataUri && !isRemotePhotoUrl) {
      Alert.alert(
        "Foto no guardable",
        "Selecciona nuevamente la foto para subirla a Cloudinary o usa una URL https valida.",
      );
      return;
    }

    setSaving(true);

    try {
      if (selectedPhotoDataUri) {
        const uploadResult = await callApi({
          endpoint: "/uploads/profile-image",
          token: session?.accessToken,
          body: {
            userId: session?.user?.id,
            imageDataUri: selectedPhotoDataUri,
          },
        });

        finalPhotoUrl = uploadResult?.imageUrl || finalPhotoUrl;
      }

      const data = await callApi({
        endpoint: "/auth/profile",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session?.user?.id,
          name: cleanName,
          alias: cleanAlias,
          photoUrl: finalPhotoUrl,
          email: cleanEmail,
        },
      });

      setPhotoUrl(data.user?.photoUrl || finalPhotoUrl);
      setSelectedPhotoDataUri("");
      onUpdateSession({
        ...session,
        user: data.user || session.user,
      });

      Alert.alert(
        "Correcto",
        "Perfil actualizado correctamente. Si cambiaste el correo, deberas confirmarlo antes de que quede activo.",
      );
      onBack();
    } catch (error) {
      Alert.alert("Error", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.formContainer}>
      <Text style={styles.formTitle}>Configurar perfil</Text>
      <Text style={styles.formSubtitle}>Edita tus datos personales.</Text>

      <TextField
        label="Nombre"
        value={name}
        onChangeText={setName}
        placeholder="Tu nombre"
      />

      <TextField
        label="Alias"
        value={alias}
        onChangeText={setAlias}
        placeholder="Alias sin espacios"
      />

      <TextField
        label="Correo"
        value={email}
        onChangeText={setEmail}
        placeholder="correo@dominio.com"
        keyboardType="email-address"
      />

      <Text style={styles.label}>Foto de perfil</Text>

      {photoUrl ? (
        <Image source={{ uri: photoUrl }} style={styles.profileImage} />
      ) : null}

      <Pressable style={styles.secondaryButton} onPress={pickImage}>
        <Text style={styles.secondaryButtonText}>Seleccionar foto</Text>
      </Pressable>

      <TextField
        label="Foto URL (opcional)"
        value={photoUrl}
        onChangeText={(value) => {
          setPhotoUrl(value);
          setSelectedPhotoDataUri("");
        }}
        placeholder="https://..."
      />

      <Pressable
        onPress={onSubmit}
        disabled={saving}
        style={[styles.primaryButton, saving && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0b1f29" />
        ) : (
          <Text style={styles.primaryButtonText}>Guardar perfil</Text>
        )}
      </Pressable>

      <Pressable onPress={onBack} style={styles.linkButton}>
        <Text style={styles.linkText}>Volver</Text>
      </Pressable>
    </ScrollView>
  );
};

const PreferencesScreen = ({ session, onBack, onUpdateSession }) => {
  const [language, setLanguage] = useState(session?.user?.language || "es");
  const [theme, setTheme] = useState(session?.user?.theme || "DARK");
  const [explicitContent, setExplicitContent] = useState(
    session?.user?.explicitContent || false,
  );
  const [showRecentActivity, setShowRecentActivity] = useState(
    session?.user?.showRecentActivity || false,
  );
  const [orderNotifications, setOrderNotifications] = useState(
    session?.user?.orderNotifications ?? true,
  );
  const [promotionNotifications, setPromotionNotifications] = useState(
    session?.user?.promotionNotifications || false,
  );
  const [messageNotifications, setMessageNotifications] = useState(true);
  const [saving, setSaving] = useState(false);

  const requestNotificationPermission = async () => {
    if (IS_EXPO_GO) {
      Alert.alert(
        "Expo Go",
        "Las notificaciones push no estan disponibles en Expo Go. Usa un development build para probarlas.",
      );
      return false;
    }

    const Notifications = getNotificationsModule();
    if (!Notifications) {
      Alert.alert(
        "Error",
        "No se pudo cargar el modulo de notificaciones en este dispositivo.",
      );
      return false;
    }

    const current = await Notifications.getPermissionsAsync();

    if (current.granted) {
      return true;
    }

    const requested = await Notifications.requestPermissionsAsync();

    if (!requested.granted) {
      Alert.alert(
        "Permiso requerido",
        "Para recibir notificaciones debes activarlas desde la configuracion del telefono.",
      );
      return false;
    }

    return true;
  };

  const toggleOrderNotifications = async () => {
    if (!orderNotifications) {
      const allowed = await requestNotificationPermission();
      if (!allowed) return;
    }

    setOrderNotifications(!orderNotifications);
  };

  const togglePromotionNotifications = async () => {
    if (!promotionNotifications) {
      const allowed = await requestNotificationPermission();
      if (!allowed) return;
    }

    setPromotionNotifications(!promotionNotifications);
  };

  const onSubmit = async () => {
    setSaving(true);

    try {
      const data = await callApi({
        endpoint: "/auth/preferences",
        method: "PATCH",
        token: session?.accessToken,
        body: {
          userId: session?.user?.id,
          language,
          theme: theme === "DARK" ? "DARK" : theme,
          explicitContent,
          showRecentActivity,
          orderNotifications,
          promotionNotifications,
        },
      });

      onUpdateSession({
        ...session,
        user: {
          ...session.user,
          ...(data.user || {}),
          language,
          theme,
          explicitContent,
          showRecentActivity,
          orderNotifications,
          promotionNotifications,
        },
      });

      Alert.alert("Correcto", "Preferencias actualizadas correctamente.");
      onBack();
    } catch (error) {
      Alert.alert("Error", error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.preferencesContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.preferencesHeader}>
        <View style={styles.preferencesHeaderShape} />
        <Pressable style={styles.preferencesBackButton} onPress={onBack}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#00d9d9" />
          <Text style={styles.preferencesBackText}>Atras</Text>
        </Pressable>
        <Text style={styles.preferencesTitle}>Preferencias</Text>
        <Text style={styles.preferencesSubtitle}>
          Personaliza tu experiencia exactamente como la quieres
        </Text>
      </View>

      <View style={styles.preferencesSection}>
        <View style={styles.preferenceSectionHeader}>
          <MaterialCommunityIcons name="translate" size={16} color="#00d9d9" />
          <Text style={styles.preferenceSectionTitle}>Idioma</Text>
        </View>
        <View style={styles.preferenceTwoGrid}>
          <PreferenceChoice
            icon="flag-outline"
            label="Espanol"
            active={language === "es"}
            onPress={() => setLanguage("es")}
          />
          <PreferenceChoice
            icon="flag-outline"
            label="English"
            active={language === "en"}
            onPress={() => setLanguage("en")}
          />
        </View>
      </View>

      <View style={styles.preferencesSection}>
        <View style={styles.preferenceSectionHeader}>
          <MaterialCommunityIcons
            name="palette-outline"
            size={16}
            color="#00d9d9"
          />
          <Text style={styles.preferenceSectionTitle}>Tema visual</Text>
        </View>
        <View style={styles.preferenceThreeGrid}>
          <PreferenceChoice
            icon="white-balance-sunny"
            label="Light"
            active={theme === "LIGHT"}
            onPress={() => setTheme("LIGHT")}
          />
          <PreferenceChoice
            icon="moon-waning-crescent"
            label="Dark"
            active={theme === "DARK"}
            onPress={() => setTheme("DARK")}
          />
          <PreferenceChoice
            icon="monitor-cellphone"
            label="Sistema"
            active={theme === "SYSTEM"}
            onPress={() => setTheme("SYSTEM")}
          />
        </View>
      </View>

      <View style={styles.preferencesSection}>
        <View style={styles.preferenceSectionHeader}>
          <MaterialCommunityIcons
            name="shield-lock-outline"
            size={16}
            color="#00d9d9"
          />
          <Text style={styles.preferenceSectionTitle}>Privacidad</Text>
        </View>
        <View style={styles.preferenceCard}>
          <PreferenceRow
            icon="eye-off-outline"
            iconColor="#ff6b9d"
            title="Contenido explicito"
            description="Ocultar contenido marcado"
            value={explicitContent}
            onValueChange={setExplicitContent}
          />
          <PreferenceRow
            icon="history"
            iconColor="#00d9d9"
            title="Actividad reciente"
            description="Mostrar que estas haciendo"
            value={showRecentActivity}
            onValueChange={setShowRecentActivity}
          />
        </View>
      </View>

      <View style={styles.preferencesSection}>
        <View style={styles.preferenceSectionHeader}>
          <MaterialCommunityIcons
            name="bell-outline"
            size={16}
            color="#00d9d9"
          />
          <Text style={styles.preferenceSectionTitle}>Notificaciones</Text>
        </View>
        <View style={styles.preferenceCard}>
          <PreferenceRow
            icon="package-variant-closed"
            iconColor="#4a9eff"
            title="Pedidos y entregas"
            description="Estado de tus compras"
            value={orderNotifications}
            onValueChange={toggleOrderNotifications}
          />
          <PreferenceRow
            icon="gift-outline"
            iconColor="#ffa726"
            title="Promociones"
            description="Ofertas y descuentos especiales"
            value={promotionNotifications}
            onValueChange={togglePromotionNotifications}
          />
          <PreferenceRow
            icon="message-outline"
            iconColor="#b388ff"
            title="Mensajes de servicio"
            description="Actualizaciones importantes"
            value={messageNotifications}
            onValueChange={setMessageNotifications}
          />
        </View>
      </View>

      <Pressable
        onPress={onSubmit}
        disabled={saving}
        style={[styles.preferencesSaveButton, saving && styles.buttonDisabled]}
      >
        {saving ? (
          <ActivityIndicator color="#0a1929" />
        ) : (
          <>
            <MaterialCommunityIcons name="check" size={18} color="#0a1929" />
            <Text style={styles.preferencesSaveText}>Guardar cambios</Text>
          </>
        )}
      </Pressable>
    </ScrollView>
  );
};

const NotificationCard = ({ item, onPress }) => (
  <Pressable
    style={[
      styles.notificationCard,
      item.unread && styles.notificationCardUnread,
    ]}
    onPress={() => onPress(item.id)}
  >
    <View
      style={[
        styles.notificationIconBox,
        { backgroundColor: `${item.color}26` },
      ]}
    >
      <MaterialCommunityIcons name={item.icon} size={21} color={item.color} />
    </View>
    <View style={styles.notificationCopy}>
      <View style={styles.notificationTitleRow}>
        <Text style={styles.notificationTitle}>{item.title}</Text>
        {item.unread ? <View style={styles.notificationDot} /> : null}
      </View>
      <Text style={styles.notificationDescription} numberOfLines={2}>
        {item.description}
      </Text>
      <Text style={styles.notificationTime}>{item.time}</Text>
    </View>
  </Pressable>
);

const NotificationsScreen = ({ session, onBack, onOpenOrder }) => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const unreadCount = notifications.filter((item) => item.unread).length;

  const getNotificationGroup = (createdAt) => {
    const notificationDate = new Date(createdAt);
    const today = new Date();

    const isToday =
      notificationDate.getDate() === today.getDate() &&
      notificationDate.getMonth() === today.getMonth() &&
      notificationDate.getFullYear() === today.getFullYear();

    return isToday ? "Hoy" : "Anteriores";
  };

  const getNotificationIcon = (type) => {
    if (type === "ORDER_CONFIRMED") return "check-circle-outline";
    if (type === "ORDER_STATUS_CHANGED") return "truck-delivery-outline";
    if (type === "ORDER_DELIVERED") return "package-variant-closed-check";
    if (type === "ORDER_CANCELLED") return "close-circle-outline";
    return "bell-outline";
  };

  const getNotificationColor = (type) => {
    if (type === "ORDER_CANCELLED") return "#ff6b8a";
    if (type === "ORDER_DELIVERED") return "#9fe3d8";
    return "#00d9d9";
  };

  const normalizeNotification = (notification) => ({
    id: notification.id,
    title: notification.title,
    description: notification.message,
    time: formatDateTime(notification.createdAt),
    unread: !notification.isRead,
    group: getNotificationGroup(notification.createdAt),
    icon: getNotificationIcon(notification.type),
    color: getNotificationColor(notification.type),
    orderId: notification.orderId,
  });

  const loadNotifications = async () => {
    if (!session?.user?.id) return;

    setLoading(true);
    setErrorMessage("");

    try {
      const data = await callApi({
        endpoint: `/notifications?userId=${encodeURIComponent(session.user.id)}`,
        method: "GET",
        token: session?.accessToken,
      });

      const nextNotifications = (data?.notifications || []).map(
        normalizeNotification,
      );

      setNotifications(nextNotifications);
    } catch (error) {
      setErrorMessage(
        error.message || "No se pudieron cargar las notificaciones.",
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [session?.user?.id]);

  const markAsRead = async (notificationId) => {
    const notification = notifications.find(
      (item) => item.id === notificationId,
    );

    if (!notification) return;

    if (notification.unread) {
      setNotifications((current) =>
        current.map((item) =>
          item.id === notificationId ? { ...item, unread: false } : item,
        ),
      );

      try {
        await callApi({
          endpoint: `/notifications/${notificationId}/read?userId=${encodeURIComponent(
            session.user.id,
          )}`,
          method: "PATCH",
          token: session?.accessToken,
        });
      } catch (error) {
        Alert.alert(
          "Error",
          error.message || "No se pudo marcar la notificacion como leida.",
        );

        setNotifications((current) =>
          current.map((item) =>
            item.id === notificationId ? { ...item, unread: true } : item,
          ),
        );

        return;
      }
    }

    if (notification.orderId) {
      onOpenOrder(notification.orderId);
    }
  };

  const renderGroup = (groupName) => {
    const groupItems = notifications.filter((item) => item.group === groupName);

    if (groupItems.length === 0) return null;

    return (
      <View style={styles.notificationsGroup}>
        <Text style={styles.notificationsGroupTitle}>{groupName}</Text>
        {groupItems.map((item) => (
          <NotificationCard key={item.id} item={item} onPress={markAsRead} />
        ))}
      </View>
    );
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.notificationsContainer,
        styles.scrollContentSafeBottom,
      ]}
    >
      <View style={styles.preferencesHeader}>
        <View style={styles.preferencesHeaderShape} />
        <Pressable style={styles.preferencesBackButton} onPress={onBack}>
          <MaterialCommunityIcons name="arrow-left" size={18} color="#00d9d9" />
          <Text style={styles.preferencesBackText}>Atras</Text>
        </Pressable>

        <View style={styles.notificationsTitleRow}>
          <Text style={styles.preferencesTitle}>Notificaciones</Text>
          <View style={styles.notificationsBadge}>
            <Text style={styles.notificationsBadgeText}>{unreadCount}</Text>
          </View>
        </View>

        <Text style={styles.preferencesSubtitle}>
          Tienes {unreadCount} notificaciones sin leer
        </Text>
      </View>

      {loading ? (
        <View style={styles.catalogStatusBox}>
          <ActivityIndicator color="#20b2aa" />
          <Text style={styles.catalogMuted}>Cargando notificaciones...</Text>
        </View>
      ) : null}

      {!loading && errorMessage ? (
        <View style={styles.catalogStatusBox}>
          <Text style={styles.catalogErrorText}>{errorMessage}</Text>
          <Pressable style={styles.secondaryButton} onPress={loadNotifications}>
            <Text style={styles.secondaryButtonText}>Reintentar</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && !errorMessage && notifications.length === 0 ? (
        <View style={styles.catalogStatusBox}>
          <MaterialCommunityIcons
            name="bell-outline"
            size={42}
            color="#9fe3d8"
          />
          <Text style={styles.catalogMuted}>
            Todavia no tienes notificaciones del pedido.
          </Text>
        </View>
      ) : null}

      {!loading && !errorMessage ? renderGroup("Hoy") : null}
      {!loading && !errorMessage ? renderGroup("Anteriores") : null}
    </ScrollView>
  );
};

export default function App() {
  const [screen, setScreen] = useState("home");
  const [session, setSession] = useState(null);
  const [prefillEmail, setPrefillEmail] = useState("");
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [cartItems, setCartItems] = useState([]);
  const [cartReturnScreen, setCartReturnScreen] = useState("dashboard");
  const [favoriteProductIds, setFavoriteProductIds] = useState([]);
  const [favoriteItems, setFavoriteItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [lastConfirmedOrder, setLastConfirmedOrder] = useState(null);

  const cartCount = useMemo(() => getCartItemCount(cartItems), [cartItems]);
  const isVendorUser = session?.user?.role === "VENDEDOR";

  const loadFavorites = async () => {
    if (!session?.user?.id) return;

    try {
      const data = await callApi({
        endpoint: `/favorites?userId=${session.user.id}`,
        method: "GET",
        token: session?.accessToken,
      });

      const favorites = data?.favorites || [];

      setFavoriteItems(favorites);
      setFavoriteProductIds(
        favorites.map((item) => item.product?.id).filter(Boolean),
      );
    } catch (error) {
      Alert.alert("Error", "No se pudieron cargar los favoritos.");
    }
  };

  const loadOrders = async () => {
    if (!session?.user?.id) return [];

    setOrdersLoading(true);

    try {
      const data = await callApi({
        endpoint: `/orders?userId=${encodeURIComponent(session.user.id)}`,
        method: "GET",
        token: session?.accessToken,
      });
      const nextOrders = data?.orders || [];
      setOrders(nextOrders);
      return nextOrders;
    } catch (error) {
      Alert.alert("Error", error.message || "No se pudieron cargar pedidos.");
      return [];
    } finally {
      setOrdersLoading(false);
    }
  };

  const toggleFavorite = async (product) => {
    if (!session?.user?.id) {
      Alert.alert(
        "Sesion requerida",
        "Debes iniciar sesion para usar favoritos.",
      );
      return;
    }

    const productId = product?.id;

    if (!productId) {
      Alert.alert("Error", "Producto no valido.");
      return;
    }

    const isFavorite = favoriteProductIds.includes(productId);

    try {
      if (isFavorite) {
        await callApi({
          endpoint: "/favorites",
          method: "DELETE",
          token: session?.accessToken,
          body: {
            userId: session.user.id,
            productId,
          },
        });

        setFavoriteProductIds((current) =>
          current.filter((id) => id !== productId),
        );

        setFavoriteItems((current) =>
          current.filter((item) => item.product?.id !== productId),
        );
      } else {
        const data = await callApi({
          endpoint: "/favorites",
          method: "POST",
          token: session?.accessToken,
          body: {
            userId: session.user.id,
            productId,
          },
        });

        setFavoriteProductIds((current) => [
          ...new Set([...current, productId]),
        ]);

        if (data?.favorite) {
          setFavoriteItems((current) => [data.favorite, ...current]);
        }
      }
    } catch (error) {
      Alert.alert("Error", error.message || "No se pudo actualizar favoritos.");
    }
  };

  const goFavorites = async () => {
    await loadFavorites();
    setScreen("favorites");
  };

  const goLogin = () => setScreen("login");
  const goRegister = () => setScreen("register");
  const goHome = () => setScreen("home");
  const goDashboard = () => setScreen("dashboard");
  const goCatalog = () => setScreen("catalog");
  const goVendorProducts = () => setScreen("vendorProducts");

  const goOrders = async () => {
    setScreen("orders");
    await loadOrders();
  };

  const openCart = (returnScreen = "dashboard") => {
    if (isVendorUser) {
      Alert.alert(
        "Cuenta vendedor",
        "El carrito esta disponible solo para cuentas cliente.",
      );
      return;
    }

    setCartReturnScreen(returnScreen);
    setScreen("cart");
  };

  const goBackFromCart = () => setScreen(cartReturnScreen || "dashboard");

  const openCatalogProduct = (productId) => {
    setSelectedProductId(productId);
    setScreen("catalogDetail");
  };

  const openOrderDetail = (orderId) => {
    setSelectedOrderId(orderId);
    setScreen("orderDetail");
  };

  const getCartQuantity = (productId) =>
    cartItems.find((item) => item.id === productId)?.quantity || 0;

  const addProductToCart = (product) => {
    if (isVendorUser) {
      Alert.alert(
        "Cuenta vendedor",
        "Para comprar debes iniciar sesion con una cuenta cliente.",
      );
      return;
    }

    const normalizedProduct = normalizeCartProduct(product);
    const availableStock = Math.max(0, normalizedProduct.stock);

    if (!normalizedProduct.id) {
      Alert.alert("Producto no valido", "No se pudo agregar este producto.");
      return;
    }

    if (availableStock <= 0) {
      Alert.alert("Sin stock", "No se pueden agregar productos sin stock.");
      return;
    }

    const existingItem = cartItems.find(
      (item) => item.id === normalizedProduct.id,
    );

    if (existingItem) {
      if (existingItem.quantity >= availableStock) {
        Alert.alert(
          "Stock alcanzado",
          "Ya agregaste todas las unidades disponibles.",
        );
        return;
      }

      Alert.alert(
        "Producto en carrito",
        "Este producto ya esta en el carrito. Deseas aumentar la cantidad?",
        [
          { text: "No", style: "cancel" },
          {
            text: "Aumentar",
            onPress: () => {
              setCartItems((currentItems) =>
                currentItems.map((item) =>
                  item.id === normalizedProduct.id
                    ? {
                        ...item,
                        ...normalizedProduct,
                        stock: availableStock,
                        quantity: Math.min(item.quantity + 1, availableStock),
                      }
                    : item,
                ),
              );
            },
          },
        ],
      );
      return;
    }

    setCartItems((currentItems) => [
      {
        ...normalizedProduct,
        stock: availableStock,
        quantity: 1,
      },
      ...currentItems,
    ]);
    Alert.alert(
      "Producto agregado",
      `${normalizedProduct.name} se agrego al carrito.`,
    );
  };

  const updateCartQuantity = (productId, nextQuantity) => {
    setCartItems((currentItems) =>
      currentItems.map((item) => {
        if (item.id !== productId) return item;

        const maxQuantity = Math.max(1, item.stock);
        const quantity = Math.max(1, Math.min(nextQuantity, maxQuantity));
        return { ...item, quantity };
      }),
    );
  };

  const removeCartItem = (productId) => {
    setCartItems((currentItems) =>
      currentItems.filter((item) => item.id !== productId),
    );
  };

  const clearCart = () => {
    if (cartItems.length === 0) return;

    Alert.alert("Vaciar carrito", "Deseas quitar todos los productos?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Vaciar",
        style: "destructive",
        onPress: () => setCartItems([]),
      },
    ]);
  };

  const confirmCartOrder = async ({
    deliveryAddress,
    addressSuggestion,
    paymentMethod,
    contactName,
    contactPhone,
    contactEmail,
    notes,
  }) => {
    if (isVendorUser) {
      throw createAppError(
        "Para comprar debes iniciar sesion con una cuenta cliente.",
        "CUSTOMER_ROLE_REQUIRED",
      );
    }

    if (!session?.user?.id) {
      throw createAppError(
        "Debes iniciar sesion para confirmar.",
        "NO_SESSION",
      );
    }

    const destination = await geocodeDeliveryAddress(
      deliveryAddress,
      addressSuggestion,
    );

    const data = await callApi({
      endpoint: "/orders",
      method: "POST",
      token: session?.accessToken,
      body: {
        userId: session.user.id,
        deliveryAddress,
        destinationLatitude: destination.destinationLatitude,
        destinationLongitude: destination.destinationLongitude,
        destinationSector: destination.destinationSector,
        paymentMethod,
        contactName: contactName || null,
        contactPhone: contactPhone || null,
        contactEmail: contactEmail || session.user.email || null,
        notes: notes || null,
        items: cartItems.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
        })),
      },
    });

    const order = data?.order || null;
    const emailResult = data?.email;
    setCartItems([]);
    setLastConfirmedOrder(order);

    if (order) {
      setSelectedOrderId(order.id);
      setOrders((current) => [
        order,
        ...current.filter((item) => item.id !== order.id),
      ]);
    }

    if (emailResult && emailResult.sent === false) {
      const reason =
        emailResult.reason === "NO_RECIPIENT"
          ? "No habia correo destinatario para enviar el comprobante."
          : "El pedido se confirmo, pero no se pudo enviar el correo del comprobante.";

      Alert.alert("Correo no enviado", reason);
    }

    return order;
  };

  const onRegistered = (email) => {
    setPrefillEmail(email || "");
    setScreen("login");
  };

  const onLoggedIn = (nextSession) => {
    setSession(nextSession);
    setScreen(
      nextSession?.user?.mustChangePassword ? "forcePasswordChange" : "dashboard",
    );
  };

  const onForcedPasswordChanged = (nextSession) => {
    setSession(nextSession);
    setScreen("profile");
  };

  const onLogout = async () => {
    try {
      await callApi({
        endpoint: "/auth/logout",
        body: {},
        token: session?.accessToken,
      });
    } catch (_error) {
    } finally {
      setSession(null);
      setSelectedProductId(null);
      setSelectedOrderId(null);
      setCartItems([]);
      setCartReturnScreen("dashboard");
      setOrders([]);
      setLastConfirmedOrder(null);
      setPrefillEmail("");
      setScreen("home");
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.backgroundTop} />
      <View style={styles.backgroundBottom} />

      {session?.user?.mustChangePassword ? (
        <ForcePasswordChangeScreen
          session={session}
          onPasswordChanged={onForcedPasswordChanged}
        />
      ) : (
        <>
      {screen === "home" ? (
        <HomeScreen onGoLogin={goLogin} onGoRegister={goRegister} />
      ) : null}

      {screen === "register" ? (
        <RegisterScreen onBack={goHome} onRegistered={onRegistered} />
      ) : null}

      {screen === "login" ? (
        <LoginScreen
          onBack={goHome}
          onLoggedIn={onLoggedIn}
          initialEmail={prefillEmail}
        />
      ) : null}

      {screen === "dashboard" ? (
        session?.user?.role === "REPARTIDOR" ? (
          <DeliveryDashboardScreen session={session} onLogout={onLogout} />
        ) : (
          <DashboardScreen
            session={session}
            onLogout={onLogout}
            onGoChangePassword={() => setScreen("changePassword")}
            onGoProfile={() => setScreen("profile")}
            onGoPreferences={() => setScreen("preferences")}
            onGoNotifications={() => setScreen("notifications")}
            onGoCatalog={goCatalog}
            onGoFavorites={goFavorites}
            onGoOrders={goOrders}
            onGoCart={() => openCart("dashboard")}
            onGoVendorProducts={goVendorProducts}
            cartCount={cartCount}
          />
        )
      ) : null}

      {screen === "changePassword" ? (
        <ChangePasswordScreen session={session} onBack={goDashboard} />
      ) : null}

      {screen === "profile" ? (
        <ProfileScreen
          session={session}
          onBack={goDashboard}
          onUpdateSession={setSession}
        />
      ) : null}

      {screen === "preferences" ? (
        <PreferencesScreen
          session={session}
          onBack={goDashboard}
          onUpdateSession={setSession}
        />
      ) : null}

      {screen === "notifications" ? (
        <NotificationsScreen
          session={session}
          onBack={goDashboard}
          onOpenOrder={openOrderDetail}
        />
      ) : null}

      {screen === "catalog" ? (
        <CatalogScreen
          session={session}
          onBack={goDashboard}
          onOpenProduct={openCatalogProduct}
          onAddToCart={isVendorUser ? null : addProductToCart}
          onToggleFavorite={toggleFavorite}
          favoriteProductIds={favoriteProductIds}
          getCartQuantity={getCartQuantity}
          cartCount={isVendorUser ? 0 : cartCount}
          onOpenCart={isVendorUser ? null : () => openCart("catalog")}
        />
      ) : null}

      {screen === "catalogDetail" ? (
        <CatalogDetailScreen
          session={session}
          productId={selectedProductId}
          onBack={goCatalog}
          onOpenProduct={openCatalogProduct}
          onAddToCart={isVendorUser ? null : addProductToCart}
          getCartQuantity={getCartQuantity}
          cartCount={isVendorUser ? 0 : cartCount}
          onOpenCart={isVendorUser ? null : () => openCart("catalogDetail")}
        />
      ) : null}

      {screen === "favorites" ? (
        <FavoritesScreen
          favorites={favoriteItems}
          onBack={goDashboard}
          onOpenProduct={openCatalogProduct}
          onAddToCart={isVendorUser ? null : addProductToCart}
          onToggleFavorite={toggleFavorite}
          getCartQuantity={getCartQuantity}
        />
      ) : null}

      {screen === "vendorProducts" ? (
        <VendorProductsScreen session={session} onBack={goDashboard} />
      ) : null}

      {screen === "cart" ? (
        <CartScreen
          session={session}
          cartItems={cartItems}
          onBack={goBackFromCart}
          onUpdateQuantity={updateCartQuantity}
          onRemoveItem={removeCartItem}
          onClearCart={clearCart}
          onConfirmOrder={confirmCartOrder}
          onOrderConfirmed={() => setScreen("orderSuccess")}
        />
      ) : null}

      {screen === "orderSuccess" ? (
        <OrderSuccessScreen
          order={lastConfirmedOrder}
          onGoDashboard={goDashboard}
          onGoOrders={goOrders}
          onOpenOrder={openOrderDetail}
        />
      ) : null}

      {screen === "orders" ? (
        <OrdersScreen
          orders={orders}
          loading={ordersLoading}
          onRefresh={loadOrders}
          onOpenOrder={openOrderDetail}
          onBack={goDashboard}
        />
      ) : null}

      {screen === "orderDetail" ? (
        <OrderDetailScreen
          session={session}
          orderId={selectedOrderId}
          onBack={goOrders}
        />
      ) : null}
        </>
      )}

      <StatusBar style="light" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  deliveryRealMapBox: {
    width: "100%",
    height: 260,
    borderRadius: 24,
    overflow: "hidden",
    marginTop: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "rgba(144, 255, 249, 0.25)",
    backgroundColor: "#102b3a",
  },

  deliveryRealMap: {
    width: "100%",
    height: "100%",
  },

  favoriteButton: {
    position: "absolute",
    top: 14,
    right: 14,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#102938",
    borderWidth: 1,
    borderColor: "#2f9e9a",
  },
  profileImage: {
    width: 90,
    height: 90,
    borderRadius: 45,
    marginBottom: 12,
    alignSelf: "center",
  },
  safe: {
    flex: 1,
    backgroundColor: "#0d1f2b",
  },
  backgroundTop: {
    position: "absolute",
    top: -110,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 200,
    backgroundColor: "#1f6f8b",
    opacity: 0.35,
  },
  backgroundBottom: {
    position: "absolute",
    bottom: -140,
    left: -100,
    width: 330,
    height: 330,
    borderRadius: 220,
    backgroundColor: "#99c24d",
    opacity: 0.18,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 34,
    justifyContent: "center",
  },
  brand: {
    color: "#9fe3d8",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: 12,
  },
  title: {
    color: "#f9fbfd",
    fontSize: 36,
    fontWeight: "800",
    lineHeight: 42,
  },
  subtitle: {
    marginTop: 12,
    color: "#c5d4df",
    fontSize: 16,
    lineHeight: 24,
    maxWidth: 330,
  },
  heroCard: {
    marginTop: 30,
    marginBottom: 34,
    width: "100%",
    borderRadius: 22,
    minHeight: 168,
    paddingVertical: 12,
    paddingHorizontal: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#2f9e9a",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  heroLogo: {
    width: "100%",
    height: 142,
  },
  catalogContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 40,
  },
  formContainer: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 34,
    justifyContent: "center",
  },
  scrollContentSafeBottom: {
    paddingBottom: Platform.OS === "android" ? 110 : 44,
  },
  forcePasswordContainer: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 34,
    justifyContent: "center",
  },
  forcePasswordPanel: {
    borderWidth: 1,
    borderColor: "#243f52",
    backgroundColor: "#0b2132",
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 20,
  },
  forcePasswordTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  forcePasswordTitle: {
    color: "#f9fbfd",
    fontSize: 18,
    fontWeight: "900",
  },
  forcePasswordSubtitle: {
    color: "#8fd6ff",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  passwordStrengthBar: {
    flexDirection: "row",
    gap: 4,
    marginTop: -2,
    marginBottom: 10,
  },
  passwordStrengthSegment: {
    flex: 1,
    height: 3,
    borderRadius: 999,
    backgroundColor: "#31536a",
  },
  passwordStrengthSegmentOk: {
    backgroundColor: "#00d9d9",
  },
  passwordRulesBox: {
    gap: 5,
    marginTop: 4,
    marginBottom: 10,
  },
  passwordRuleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  passwordRuleText: {
    fontSize: 12,
    fontWeight: "700",
  },
  passwordRuleTextOk: {
    color: "#90fff9",
  },
  passwordRuleTextPending: {
    color: "#6f8798",
  },
  forcePasswordSaveButton: {
    marginTop: 10,
    marginBottom: 10,
  },
  forcePasswordFooter: {
    color: "#5e7c91",
    fontSize: 11,
    textAlign: "center",
  },
  formTitle: {
    color: "#f9fbfd",
    fontSize: 32,
    fontWeight: "800",
    lineHeight: 38,
  },
  catalogHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 6,
  },
  catalogHeaderCopy: {
    flex: 1,
  },
  catalogHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  catalogHeaderTitle: {
    flex: 1,
  },
  authHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
  },
  backIconButton: {
    width: 36,
    height: 36,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  authHeaderTitle: {
    flex: 1,
    color: "#f9fbfd",
    fontSize: 32,
    fontWeight: "800",
    lineHeight: 38,
    textAlign: "center",
  },
  backIconSpacer: {
    width: 36,
    height: 36,
  },
  dashboardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  dashboardIconButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  cartShortcut: {
    minWidth: 96,
    minHeight: 42,
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 12,
    backgroundColor: "#10293a",
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  headerBackShortcut: {
    width: 46,
    minHeight: 42,
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 12,
    backgroundColor: "#10293a",
    alignItems: "center",
    justifyContent: "center",
  },
  cartShortcutText: {
    color: "#d8ebf6",
    fontSize: 13,
    fontWeight: "800",
  },
  cartBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: "#20b2aa",
    alignItems: "center",
    justifyContent: "center",
  },
  cartBadgeText: {
    color: "#0b1f29",
    fontSize: 12,
    fontWeight: "900",
  },
  formSubtitle: {
    marginTop: 10,
    marginBottom: 20,
    color: "#c5d4df",
    fontSize: 15,
    lineHeight: 22,
  },
  requiredHint: {
    marginTop: -8,
    marginBottom: 12,
    color: "#9fe3d8",
    fontSize: 13,
    fontWeight: "700",
  },
  field: {
    marginBottom: 10,
  },
  label: {
    color: "#cde2ec",
    fontWeight: "700",
    marginBottom: 5,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    color: "#f9fbfd",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    borderRadius: 12,
    overflow: "hidden",
  },
  addressInputResolved: {
    borderColor: "#20b2aa",
  },
  addressInputWithSuggestions: {
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  addressInputIcon: {
    marginLeft: 12,
  },
  addressInputStatus: {
    width: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  inputControl: {
    flex: 1,
    color: "#f9fbfd",
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  addressSuggestionsBox: {
    borderWidth: 1,
    borderColor: "#2f556a",
    borderTopWidth: 0,
    backgroundColor: "#0f2635",
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    overflow: "hidden",
  },
  addressSuggestionRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: "#1f4256",
  },
  addressSuggestionContent: {
    flex: 1,
  },
  addressSuggestionTitle: {
    color: "#f6fbff",
    fontSize: 14,
    fontWeight: "900",
  },
  addressSuggestionSubtitle: {
    color: "#9cc0d4",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 3,
    lineHeight: 16,
  },
  addressLookupMessage: {
    color: "#ffd38a",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 7,
  },
  textAreaControl: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    borderRadius: 12,
    lineHeight: 20,
  },
  inputToggleButton: {
    minWidth: 46,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "stretch",
    borderLeftWidth: 1,
    borderLeftColor: "#2d5168",
    backgroundColor: "#0f2a3b",
  },
  selector: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
  },
  selectorText: {
    color: "#f9fbfd",
    fontWeight: "700",
  },
  selectorHint: {
    color: "#8cb0c3",
    marginTop: 2,
    fontSize: 12,
  },
  optionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
    marginBottom: 10,
  },
  optionColumn: {
    gap: 8,
    marginTop: 8,
    marginBottom: 10,
  },
  optionButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#143042",
  },
  optionButtonActive: {
    borderColor: "#20b2aa",
    backgroundColor: "#0f3f4f",
  },
  optionButtonText: {
    color: "#cde2ec",
    fontWeight: "700",
  },
  optionButtonTextActive: {
    color: "#90fff9",
  },
  filterRowWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  catalogFilterToolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 2,
    marginBottom: 10,
  },
  catalogFilterButton: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 14,
    backgroundColor: "#10293a",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  catalogFilterButtonActive: {
    borderColor: "#20b2aa",
    backgroundColor: "#20b2aa",
  },
  catalogFilterButtonText: {
    flex: 1,
    color: "#d8ebf6",
    fontSize: 15,
    fontWeight: "900",
    marginHorizontal: 8,
  },
  catalogFilterButtonTextActive: {
    color: "#0b1f29",
  },
  clearFiltersButton: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#7f3f4c",
    borderRadius: 14,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#3c1f2a",
  },
  clearFiltersText: {
    color: "#ffb6b6",
    fontSize: 13,
    fontWeight: "900",
  },
  activeFiltersContent: {
    gap: 8,
    paddingBottom: 10,
  },
  activeFilterChip: {
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: "#0f3f4f",
  },
  activeFilterChipText: {
    color: "#90fff9",
    fontSize: 12,
    fontWeight: "800",
  },
  compactFiltersPanel: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#0f2635",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  compactFilterToggles: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  compactPriceRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  compactPriceField: {
    flex: 1,
  },
  compactPriceLabel: {
    color: "#9cc0d4",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 5,
    textTransform: "uppercase",
  },
  compactPriceInput: {
    minHeight: 42,
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    color: "#f9fbfd",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  compactFilterGroupsContent: {
    gap: 10,
    paddingRight: 2,
  },
  compactFilterGroup: {
    width: 170,
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 14,
    padding: 10,
  },
  compactFilterGroupTitle: {
    color: "#f6fbff",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 8,
  },
  compactFilterOptionsList: {
    maxHeight: 190,
  },
  compactFilterOption: {
    minHeight: 34,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
    marginBottom: 6,
    backgroundColor: "#143042",
  },
  compactFilterActive: {
    backgroundColor: "#20b2aa",
  },
  compactFilterOptionText: {
    color: "#d8ebf6",
    fontSize: 13,
    fontWeight: "800",
  },
  compactFilterActiveText: {
    color: "#0b1f29",
  },
  selectOptionsCard: {
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 12,
    backgroundColor: "#10293a",
    marginTop: -2,
    marginBottom: 10,
    overflow: "hidden",
  },
  selectOptionItem: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#1f4256",
  },
  selectOptionItemActive: {
    backgroundColor: "#0f3f4f",
  },
  selectOptionText: {
    color: "#d8ebf6",
    fontWeight: "600",
  },
  selectOptionTextActive: {
    color: "#90fff9",
  },
  filterPill: {
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#143042",
  },
  filterPillActive: {
    borderColor: "#20b2aa",
    backgroundColor: "#0f3f4f",
  },
  filterPillText: {
    color: "#d5e7f1",
    fontWeight: "700",
    fontSize: 13,
  },
  filterPillTextActive: {
    color: "#90fff9",
  },
  primaryButton: {
    backgroundColor: "#20b2aa",
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 8,
    marginBottom: 12,
  },
  primaryButtonText: {
    color: "#0b1f29",
    fontSize: 17,
    fontWeight: "800",
  },
  secondaryButton: {
    borderWidth: 1.5,
    borderColor: "#9fe3d8",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    marginBottom: 10,
  },
  secondaryButtonText: {
    color: "#e7f7f4",
    fontSize: 16,
    fontWeight: "700",
  },
  buttonContentRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  linkButton: {
    alignItems: "center",
  },
  recoverPasswordButton: {
    marginTop: 2,
    marginBottom: 12,
  },
  linkText: {
    color: "#9fe3d8",
    fontWeight: "700",
  },
  userCard: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#143042",
    borderRadius: 14,
    padding: 14,
    gap: 5,
    marginBottom: 16,
  },
  userLabel: {
    color: "#8cb0c3",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  userValue: {
    color: "#f9fbfd",
    fontSize: 16,
    marginBottom: 8,
  },
  suggestionsCard: {
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 12,
    backgroundColor: "#10293a",
    marginTop: 4,
    marginBottom: 10,
    overflow: "hidden",
  },
  suggestionItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#1f4256",
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "stretch",
    borderBottomWidth: 1,
    borderBottomColor: "#1f4256",
  },
  suggestionItemMain: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: "center",
  },
  suggestionText: {
    color: "#d8ebf6",
    fontWeight: "600",
  },
  suggestionMeta: {
    color: "#6df0d5",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 2,
  },
  suggestionCartButton: {
    width: 48,
    backgroundColor: "#20b2aa",
    alignItems: "center",
    justifyContent: "center",
  },
  catalogCounter: {
    color: "#a9c6d6",
    fontSize: 13,
    marginBottom: 12,
  },
  catalogStatusBox: {
    paddingVertical: 14,
    alignItems: "center",
    gap: 10,
  },
  catalogMuted: {
    color: "#9dbbca",
    fontSize: 14,
    marginTop: 6,
    marginBottom: 8,
  },
  catalogErrorText: {
    color: "#ffb6b6",
    textAlign: "center",
    marginBottom: 10,
  },
  catalogCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  catalogCardPressable: {
    width: "100%",
  },
  catalogCardActions: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  catalogImage: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 12,
    backgroundColor: "#1c3c4f",
    marginBottom: 10,
  },
  catalogImageFallback: {
    justifyContent: "center",
    alignItems: "center",
  },
  catalogProductName: {
    color: "#f6fbff",
    fontSize: 18,
    fontWeight: "800",
  },
  catalogProductDescription: {
    marginTop: 6,
    color: "#c9deea",
    fontSize: 14,
    lineHeight: 20,
  },
  catalogProductMeta: {
    marginTop: 8,
    color: "#9cc0d4",
    fontSize: 13,
  },
  catalogProductPrice: {
    marginTop: 8,
    color: "#6df0d5",
    fontSize: 20,
    fontWeight: "800",
  },
  catalogProductStock: {
    marginTop: 2,
    color: "#b6d7e8",
    fontSize: 13,
  },
  vendorSummaryCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  vendorSummaryIcon: {
    width: 50,
    height: 50,
    borderRadius: 14,
    backgroundColor: "#9fe3d8",
    alignItems: "center",
    justifyContent: "center",
  },
  vendorSummaryCopy: {
    flex: 1,
  },
  vendorSummaryTitle: {
    color: "#f6fbff",
    fontSize: 18,
    fontWeight: "900",
  },
  vendorSummaryMeta: {
    color: "#9cc0d4",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 4,
  },
  vendorFormCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#10293a",
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  vendorProductPreview: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderRadius: 12,
    backgroundColor: "#1c3c4f",
    marginTop: 4,
    marginBottom: 10,
  },
  vendorProductActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  vendorActionButton: {
    flex: 1,
    marginBottom: 0,
  },
  vendorActivateButton: {
    borderColor: "#ffd38a",
  },
  vendorInactivePill: {
    borderColor: "#6f8798",
    backgroundColor: "#263d4d",
  },
  cartInlineStatus: {
    color: "#9fe3d8",
    fontSize: 13,
    fontWeight: "800",
  },
  cartAddButton: {
    minHeight: 40,
    borderRadius: 12,
    backgroundColor: "#20b2aa",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  cartAddButtonText: {
    color: "#0b1f29",
    fontSize: 14,
    fontWeight: "900",
  },
  paginationRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  paginationButton: {
    flex: 1,
  },
  detailCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 12,
    marginBottom: 14,
  },
  detailImage: {
    width: "100%",
    aspectRatio: 16 / 10,
    borderRadius: 14,
    marginBottom: 12,
    backgroundColor: "#1c3c4f",
  },
  backActionButton: {
    marginTop: 10,
    marginBottom: 8,
  },
  detailTitle: {
    color: "#f6fbff",
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 30,
  },
  detailDescription: {
    marginTop: 10,
    color: "#c9deea",
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 10,
  },
  detailBullet: {
    color: "#cde6f4",
    fontSize: 14,
    marginTop: 2,
  },
  relatedContainer: {
    marginBottom: 10,
  },
  relatedTitle: {
    color: "#f6fbff",
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 8,
  },
  cartSummaryRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  cartSummaryCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#10293a",
    borderRadius: 14,
    padding: 12,
  },
  cartSummaryLabel: {
    color: "#9cc0d4",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  cartSummaryValue: {
    color: "#f6fbff",
    fontSize: 24,
    fontWeight: "900",
    marginTop: 4,
  },
  cartItemCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
    flexDirection: "row",
    gap: 12,
  },
  cartImage: {
    width: 92,
    height: 92,
    borderRadius: 12,
    backgroundColor: "#1c3c4f",
  },
  cartItemBody: {
    flex: 1,
  },
  cartItemName: {
    color: "#f6fbff",
    fontSize: 17,
    fontWeight: "800",
    lineHeight: 22,
  },
  cartSubtotal: {
    color: "#d8ebf6",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 6,
  },
  cartQuantityLabel: {
    color: "#cde6f4",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 6,
  },
  cartQuantityRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  quantityButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#3f6378",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#143042",
  },
  quantityButtonLimit: {
    borderColor: "#7f6d3f",
    backgroundColor: "#3c3320",
  },
  quantityText: {
    minWidth: 28,
    color: "#f9fbfd",
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
  },
  cartRemoveButton: {
    width: 36,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#7f3f4c",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#3c1f2a",
  },
  cartWarningText: {
    color: "#ffd38a",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 8,
  },
  cartTotalBox: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#10293a",
    borderRadius: 16,
    padding: 14,
    marginTop: 4,
    marginBottom: 10,
  },
  cartTotalLabel: {
    color: "#9cc0d4",
    fontSize: 13,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  cartTotalItems: {
    color: "#f6fbff",
    fontSize: 24,
    fontWeight: "900",
    marginTop: 4,
    marginBottom: 12,
  },
  cartTotalValue: {
    color: "#6df0d5",
    fontSize: 28,
    fontWeight: "900",
    marginTop: 4,
    marginBottom: 12,
  },
  checkoutBox: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  checkoutConfirmButton: {
    marginBottom: 2,
  },
  sectionTitle: {
    color: "#f6fbff",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 8,
    marginTop: 6,
  },
  finalSummaryBox: {
    borderWidth: 1,
    borderColor: "#3f6378",
    backgroundColor: "#0f2635",
    borderRadius: 14,
    padding: 12,
    marginTop: 6,
    marginBottom: 10,
  },
  finalSummaryText: {
    color: "#d8ebf6",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 6,
  },
  successHero: {
    alignItems: "center",
    marginBottom: 14,
    gap: 8,
  },
  confirmationCard: {
    borderWidth: 1,
    borderColor: "#20b2aa",
    backgroundColor: "#10293a",
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  confirmationHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  confirmationIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#9fe3d8",
    alignItems: "center",
    justifyContent: "center",
  },
  confirmationHeaderCopy: {
    flex: 1,
  },
  confirmationEyebrow: {
    color: "#9fe3d8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  confirmationTitle: {
    color: "#f6fbff",
    fontSize: 22,
    fontWeight: "900",
    marginTop: 3,
  },
  confirmationInfoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  confirmationInfoItem: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 104,
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#0f2635",
    borderRadius: 12,
    padding: 10,
    justifyContent: "space-between",
  },
  confirmationInfoLabel: {
    color: "#9cc0d4",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    marginTop: 8,
  },
  confirmationInfoValue: {
    color: "#f6fbff",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 5,
  },
  confirmationInfoValueHighlight: {
    color: "#ffd38a",
    fontSize: 18,
  },
  confirmationDivider: {
    height: 1,
    backgroundColor: "#2f556a",
    marginVertical: 14,
  },
  confirmationSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  confirmationSectionLabel: {
    color: "#9fe3d8",
    fontSize: 13,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  confirmationAddress: {
    color: "#f6fbff",
    fontSize: 16,
    fontWeight: "800",
    lineHeight: 22,
    marginTop: 8,
  },
  confirmationCount: {
    color: "#c9deea",
    fontSize: 13,
    fontWeight: "800",
  },
  confirmationProductRow: {
    borderBottomWidth: 1,
    borderBottomColor: "#2f556a",
    paddingVertical: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  confirmationProductText: {
    flex: 1,
  },
  confirmationProductName: {
    color: "#f6fbff",
    fontSize: 15,
    fontWeight: "900",
    lineHeight: 20,
  },
  confirmationProductMeta: {
    color: "#9cc0d4",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 3,
  },
  confirmationProductSubtotal: {
    color: "#d8ebf6",
    fontSize: 14,
    fontWeight: "900",
  },
  confirmationTotalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 14,
  },
  confirmationTotalLabel: {
    color: "#c9deea",
    fontSize: 14,
    fontWeight: "900",
  },
  confirmationTotalValue: {
    color: "#ffd38a",
    fontSize: 22,
    fontWeight: "900",
  },
  confirmationFootnote: {
    color: "#9fe3d8",
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 18,
    marginTop: 14,
  },
  confirmationMuted: {
    color: "#c9deea",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  orderCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  orderCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 6,
  },
  orderNumber: {
    flex: 1,
    color: "#f6fbff",
    fontSize: 20,
    fontWeight: "900",
  },
  orderMeta: {
    color: "#c9deea",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  orderStatusPill: {
    borderWidth: 1,
    borderColor: "#20b2aa",
    borderRadius: 999,
    backgroundColor: "#0f3f4f",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  orderStatusText: {
    color: "#90fff9",
    fontSize: 12,
    fontWeight: "900",
  },
  deliveryScreenFrame: {
    flexGrow: 1,
    paddingHorizontal: 26,
    paddingTop: 28,
    paddingBottom: 34,
    backgroundColor: "#061a2c",
  },
  deliveryProfileCard: {
    minHeight: 58,
    borderWidth: 1,
    borderColor: "#00d9d9",
    backgroundColor: "#073f51",
    borderRadius: 9,
    paddingHorizontal: 13,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 10,
  },
  deliveryDriverName: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  deliveryDriverStatus: {
    color: "#bcefff",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },
  deliveryEarningsCard: {
    minHeight: 84,
    borderRadius: 9,
    backgroundColor: "#15c8c6",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 28,
  },
  deliveryEarningsLabel: {
    color: "#063044",
    fontSize: 11,
    fontWeight: "900",
  },
  deliveryEarningsValue: {
    color: "#051827",
    fontSize: 25,
    fontWeight: "900",
    marginTop: 4,
  },
  deliveryEarningsSub: {
    color: "#07515d",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 4,
  },
  deliveryListTitle: {
    color: "#00f0ff",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginBottom: 13,
  },
  deliveryAvailableCard: {
    borderWidth: 1,
    borderColor: "#0fa6bd",
    backgroundColor: "#0b4254",
    borderRadius: 7,
    paddingHorizontal: 11,
    paddingVertical: 10,
    marginBottom: 8,
  },
  deliveryAvailableTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 5,
  },
  deliveryOrderCode: {
    color: "#00f0ff",
    fontSize: 13,
    fontWeight: "900",
  },
  deliveryAvailableTime: {
    color: "#a7c2cc",
    fontSize: 11,
    fontWeight: "700",
  },
  deliveryOriginLine: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 17,
  },
  deliveryAddressLine: {
    color: "#c7dde5",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 17,
  },
  deliveryAvailableBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 8,
  },
  deliveryCardStrong: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  deliveryCardPrice: {
    color: "#00f0ff",
    fontSize: 11,
    fontWeight: "900",
  },
  deliveryEmptyCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#113247",
    borderRadius: 9,
    padding: 16,
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  deliveryActiveCard: {
    borderWidth: 1,
    borderColor: "#00d9d9",
    backgroundColor: "#073f51",
    borderRadius: 8,
    padding: 12,
    marginBottom: 18,
  },
  deliverySectionTitle: {
    color: "#00f0ff",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
    marginBottom: 6,
  },
  deliveryBackLink: {
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  deliveryBackText: {
    color: "#00f0ff",
    fontSize: 12,
    fontWeight: "900",
  },
  deliveryDetailHero: {
    borderWidth: 1,
    borderColor: "#0ec7d8",
    backgroundColor: "#073f51",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 18,
  },
  deliveryHeroCode: {
    color: "#00f0ff",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 8,
  },
  deliveryHeroSub: {
    color: "#bcefff",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 18,
  },
  deliveryHeroRight: {
    alignItems: "flex-end",
    justifyContent: "flex-end",
  },
  deliveryHeroPrice: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 8,
  },
  deliveryHeroState: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  deliveryDetailSection: {
    borderWidth: 1,
    borderColor: "#2d6376",
    backgroundColor: "#15394d",
    borderRadius: 7,
    padding: 12,
    marginBottom: 18,
  },
  deliverySectionLabel: {
    color: "#00f0ff",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
    marginBottom: 9,
  },
  deliveryDetailPrimary: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 18,
  },
  deliveryDetailMuted: {
    color: "#c7dde5",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 18,
  },
  deliveryDetailProduct: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 19,
  },
  deliveryActionRow: {
    flexDirection: "row",
    gap: 9,
    marginTop: 12,
  },
  deliveryOutlineButton: {
    flex: 1,
    minHeight: 31,
    borderWidth: 1,
    borderColor: "#4c86a0",
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0d3147",
  },
  deliveryOutlineButtonWide: {
    minHeight: 34,
    borderWidth: 1,
    borderColor: "#4c86a0",
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0d3147",
    marginBottom: 16,
  },
  deliveryOutlineButtonText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  deliveryRouteBadge: {
    borderWidth: 1,
    borderColor: "#00f0ff",
    borderRadius: 7,
    minHeight: 32,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  deliveryRouteBadgeText: {
    color: "#00f0ff",
    fontSize: 12,
    fontWeight: "900",
  },
  deliveryMapMock: {
    height: 224,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#195979",
    marginBottom: 20,
    position: "relative",
  },
  deliveryMapLineV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: "rgba(128, 216, 230, 0.13)",
  },
  deliveryMapLineH: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(128, 216, 230, 0.13)",
  },
  deliveryRouteDash: {
    position: "absolute",
    left: 72,
    top: 95,
    width: 205,
    borderTopWidth: 1.5,
    borderTopColor: "#00d9d9",
    borderStyle: "dashed",
    transform: [{ rotate: "31deg" }],
    opacity: 0.6,
  },
  deliveryRouteStart: {
    position: "absolute",
    left: 50,
    top: 57,
    width: 11,
    height: 11,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: "#03121b",
    backgroundColor: "#00f0ff",
  },
  deliveryRouteEnd: {
    position: "absolute",
    right: 36,
    bottom: 31,
    width: 7,
    height: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "#03121b",
    backgroundColor: "#ff4f7a",
  },
  deliveryRouteEta: {
    position: "absolute",
    left: 12,
    bottom: 12,
    borderWidth: 1,
    borderColor: "#00f0ff",
    borderRadius: 5,
    paddingHorizontal: 9,
    paddingVertical: 7,
    backgroundColor: "#087383",
  },
  deliveryRouteEtaText: {
    color: "#00f0ff",
    fontSize: 11,
    fontWeight: "900",
  },
  deliveryRouteInfo: {
    borderWidth: 1,
    borderColor: "#0fa6bd",
    backgroundColor: "#0b4254",
    borderRadius: 8,
    padding: 12,
    gap: 7,
    marginBottom: 20,
  },
  deliveryRouteInfoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  deliveryRouteLabel: {
    color: "#bcefff",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 18,
    minWidth: 78,
  },
  deliveryRouteValue: {
    flex: 1,
    color: "#00f0ff",
    fontSize: 12,
    fontWeight: "900",
    lineHeight: 18,
    textAlign: "right",
  },
  deliveryConfirmHero: {
    borderWidth: 1,
    borderColor: "#00f0ff",
    backgroundColor: "#073f51",
    borderRadius: 7,
    alignItems: "center",
    paddingVertical: 22,
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  deliveryConfirmText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 8,
    textAlign: "center",
  },
  deliveryConfirmCode: {
    color: "#00f0ff",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 6,
  },
  deliveryConfirmMuted: {
    color: "#bcefff",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 7,
  },
  deliveryValidationCard: {
    borderWidth: 1,
    borderColor: "#2d6376",
    backgroundColor: "#15394d",
    borderRadius: 7,
    padding: 12,
    marginBottom: 18,
  },
  deliveryValidationLine: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 20,
  },
  deliveryValidationState: {
    color: "#00f0ff",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 14,
  },
  deliveryControlCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#10293a",
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  deliveryAvailabilityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  deliveryAvailabilityCopy: {
    flex: 1,
  },
  deliveryWarningText: {
    color: "#ffd38a",
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 18,
    marginTop: 10,
  },
  deliveryRouteGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
    marginBottom: 8,
  },
  deliveryLocationGrid: {
    gap: 8,
  },
  deliveryItemRow: {
    borderTopWidth: 1,
    borderTopColor: "#1f4256",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 8,
    marginTop: 8,
  },
  deliveryItemName: {
    flex: 1,
    color: "#f6fbff",
    fontSize: 13,
    fontWeight: "800",
  },
  deliveryItemPrice: {
    color: "#9fe3d8",
    fontSize: 13,
    fontWeight: "900",
  },
  deliveryTrackingMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
  },
  deliveryTrackingText: {
    flex: 1,
    color: "#c9deea",
    fontSize: 13,
    fontWeight: "700",
  },
  deliveryCardAction: {
    marginTop: 12,
    marginBottom: 0,
  },
  liveTrackingCard: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#112b3c",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  liveTrackingHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  liveBadge: {
    borderRadius: 999,
    backgroundColor: "#20b2aa",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveBadgeMuted: {
    backgroundColor: "#3f6378",
  },
  liveBadgeText: {
    color: "#0b1f29",
    fontSize: 12,
    fontWeight: "900",
  },
  simulatedMap: {
    height: 150,
    borderWidth: 1,
    borderColor: "#3f6378",
    borderRadius: 14,
    backgroundColor: "#0f2635",
    marginBottom: 12,
    overflow: "hidden",
    justifyContent: "center",
  },
  mapRouteLine: {
    position: "absolute",
    left: "12%",
    right: "12%",
    top: "50%",
    height: 6,
    borderRadius: 999,
    backgroundColor: "#28495c",
  },
  mapRouteProgress: {
    position: "absolute",
    left: "12%",
    top: "50%",
    height: 6,
    maxWidth: "76%",
    borderRadius: 999,
    backgroundColor: "#20b2aa",
  },
  mapOriginPin: {
    position: "absolute",
    left: "8%",
    top: "42%",
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#9fe3d8",
    alignItems: "center",
    justifyContent: "center",
  },
  mapDriverPin: {
    position: "absolute",
    left: "48%",
    top: "34%",
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#20b2aa",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#dff5f2",
  },
  mapDestinationPin: {
    position: "absolute",
    right: "8%",
    top: "42%",
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#ffd38a",
    alignItems: "center",
    justifyContent: "center",
  },
  mapSectorLabel: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    color: "#f6fbff",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },
  liveTrackingGrid: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 8,
  },
  liveMetric: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#10293a",
    borderRadius: 12,
    padding: 10,
  },
  liveMetricValue: {
    color: "#f6fbff",
    fontSize: 15,
    fontWeight: "900",
    marginTop: 5,
  },
  trackingMessage: {
    color: "#9fe3d8",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 8,
    lineHeight: 18,
  },
  trackingStep: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#10293a",
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    gap: 10,
  },
  trackingStepCurrent: {
    borderColor: "#20b2aa",
    backgroundColor: "#0f3f4f",
  },
  trackingStepTextBox: {
    flex: 1,
  },
  trackingStepTitle: {
    color: "#f6fbff",
    fontSize: 16,
    fontWeight: "900",
  },
  orderHistoryRow: {
    borderWidth: 1,
    borderColor: "#2f556a",
    backgroundColor: "#10293a",
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    gap: 10,
  },
  orderHistoryCopy: {
    flex: 1,
  },
  profileContainer: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 0,
    paddingBottom: 34,
  },
  profileHero: {
    minHeight: 210,
    marginHorizontal: -22,
    marginBottom: 16,
    paddingTop: 24,
    paddingHorizontal: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0f3f4f",
    overflow: "hidden",
  },
  profileHeroGlow: {
    position: "absolute",
    right: -60,
    bottom: -60,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "#00d9d9",
    opacity: 0.08,
  },
  profileSettingsButton: {
    position: "absolute",
    top: 18,
    right: 22,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#00d9d9",
    backgroundColor: "#0a1929",
  },
  profileAvatarOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#00d9d9",
    backgroundColor: "#00d9d9",
    shadowColor: "#00d9d9",
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
    marginBottom: 12,
  },
  profileAvatarFallback: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: "#50d7d1",
    alignItems: "center",
    justifyContent: "center",
  },
  profileAvatarImage: {
    width: 78,
    height: 78,
    borderRadius: 39,
  },
  profileName: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },
  profileEmail: {
    color: "#b0b8c1",
    fontSize: 13,
    marginTop: 4,
  },
  profileActiveBadge: {
    marginTop: 10,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#00d9d9",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  profileActiveBadgeText: {
    color: "#0a1929",
    fontSize: 11,
    fontWeight: "900",
  },
  profileStatsGrid: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },
  profileStatCard: {
    flex: 1,
    minHeight: 72,
    borderWidth: 1,
    borderColor: "#2d4155",
    borderRadius: 12,
    backgroundColor: "#1a2d3a",
    alignItems: "center",
    justifyContent: "center",
  },
  profileStatValue: {
    color: "#00d9d9",
    fontSize: 18,
    fontWeight: "900",
  },
  profileStatLabel: {
    color: "#b0b8c1",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 4,
  },
  profileDivider: {
    height: 1,
    backgroundColor: "#2d4155",
    marginBottom: 16,
  },
  profileQuickGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 18,
  },
  profileQuickAction: {
    flexBasis: "48%",
    flexGrow: 1,
    minHeight: 64,
    borderWidth: 1,
    borderColor: "#2d4155",
    borderRadius: 12,
    backgroundColor: "#0f2230",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  profileQuickActionText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
    textAlign: "center",
  },
  profileSectionTitle: {
    color: "#9bb8cf",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginTop: 8,
    marginBottom: 8,
  },
  profileMenuItem: {
    minHeight: 50,
    borderBottomWidth: 1,
    borderBottomColor: "#2d4155",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  profileMenuLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  profileMenuLabel: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  profileMenuBadge: {
    minWidth: 24,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 7,
    backgroundColor: "#ff6b9d",
  },
  profileMenuBadgeText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  profileLogoutButton: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#7f3f4c",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
    backgroundColor: "#2b1720",
  },
  profileLogoutText: {
    color: "#ffb6c9",
    fontSize: 13,
    fontWeight: "900",
  },
  preferencesContainer: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 0,
    paddingBottom: 34,
  },
  preferencesHeader: {
    marginHorizontal: -18,
    marginBottom: 22,
    paddingTop: 26,
    paddingHorizontal: 18,
    paddingBottom: 24,
    backgroundColor: "#1d3639",
    overflow: "hidden",
  },
  preferencesHeaderShape: {
    position: "absolute",
    right: -30,
    bottom: -50,
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1,
    borderColor: "#00d9d9",
    opacity: 0.12,
  },
  preferencesBackButton: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 18,
  },
  preferencesBackText: {
    color: "#00d9d9",
    fontSize: 13,
    fontWeight: "900",
  },
  preferencesTitle: {
    color: "#ffffff",
    fontSize: 28,
    fontWeight: "900",
  },
  preferencesSubtitle: {
    color: "#b0b8c1",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  preferencesSection: {
    marginBottom: 22,
  },
  preferenceSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  preferenceSectionTitle: {
    color: "#b0f7f7",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  preferenceTwoGrid: {
    flexDirection: "row",
    gap: 10,
  },
  preferenceThreeGrid: {
    flexDirection: "row",
    gap: 8,
  },
  preferenceChoice: {
    flex: 1,
    minHeight: 52,
    borderWidth: 1,
    borderColor: "#2d4155",
    borderRadius: 12,
    backgroundColor: "#1a2d3a",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  preferenceChoiceActive: {
    borderWidth: 2,
    borderColor: "#00d9d9",
    backgroundColor: "#00d9d9",
  },
  preferenceChoiceText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center",
  },
  preferenceChoiceTextActive: {
    color: "#0a1929",
  },
  preferenceCard: {
    borderWidth: 0.5,
    borderColor: "#2d4155",
    borderRadius: 12,
    backgroundColor: "#1a2d3a",
    overflow: "hidden",
  },
  preferenceRow: {
    minHeight: 72,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: "#2d4155",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  preferenceIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  preferenceRowCopy: {
    flex: 1,
  },
  preferenceRowTitle: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  preferenceRowDescription: {
    color: "#b0b8c1",
    fontSize: 12,
    marginTop: 3,
  },
  toggleTrack: {
    width: 44,
    height: 24,
    borderRadius: 12,
    padding: 2,
    backgroundColor: "#253447",
    justifyContent: "center",
  },
  toggleTrackOn: {
    backgroundColor: "#00d9d9",
  },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#ffffff",
  },
  toggleThumbOn: {
    alignSelf: "flex-end",
  },
  preferencesSaveButton: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#00d9d9",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  preferencesSaveText: {
    color: "#0a1929",
    fontSize: 15,
    fontWeight: "900",
  },
  notificationsContainer: {
    flexGrow: 1,
    paddingHorizontal: 18,
    paddingTop: 0,
    paddingBottom: 34,
  },
  notificationsTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  notificationsBadge: {
    minWidth: 26,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    backgroundColor: "#ff6b9d",
  },
  notificationsBadgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  notificationsGroup: {
    marginBottom: 22,
  },
  notificationsGroupTitle: {
    color: "#b0f7f7",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginBottom: 10,
  },
  notificationCard: {
    borderWidth: 1,
    borderColor: "#2d4155",
    borderRadius: 12,
    backgroundColor: "#1a2d3a",
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    gap: 12,
  },
  notificationCardUnread: {
    borderLeftWidth: 4,
    borderLeftColor: "#00d9d9",
    backgroundColor: "#20384a",
  },
  notificationIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationCopy: {
    flex: 1,
  },
  notificationTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  notificationTitle: {
    flex: 1,
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  notificationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#00d9d9",
  },
  notificationDescription: {
    color: "#b0b8c1",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  notificationTime: {
    color: "#7d9ab0",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 8,
  },
  apiHint: {
    position: "absolute",
    bottom: 8,
    left: 12,
    right: 12,
    textAlign: "center",
    color: "#7d9ab0",
    fontSize: 11,
  },
});
