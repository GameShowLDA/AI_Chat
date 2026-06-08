import axios from 'axios';

export const http = axios.create({
  baseURL: '/local-api',
  timeout: 20_000
});

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error)) {
      return Promise.reject(new Error(error.response?.data?.error ?? error.message));
    }
    return Promise.reject(error);
  }
);
