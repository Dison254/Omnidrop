import { Platform } from 'react-native';

const defaultApiUrl =
  Platform.OS === 'android'
    ? 'http://10.0.2.2:8080/api/v1'
    : 'http://localhost:8080/api/v1';

export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || defaultApiUrl
).replace(/\/$/, '');

export const HEALTH_URL = API_BASE_URL.replace(/\/api\/v1$/, '') + '/healthz';
export const APP_NAME = process.env.EXPO_PUBLIC_APP_NAME || 'SparkDrop';
export const DEFAULT_TOWN = process.env.EXPO_PUBLIC_DEFAULT_TOWN || 'Chuka';
export const CURRENCY = process.env.EXPO_PUBLIC_CURRENCY || 'KES';
