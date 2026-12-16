import axios from "axios";
import { SESSION_INVALID } from "./constants/auth.js";
import { WORKER_API_URL } from "./constants/network.js";


const workerApi = axios.create({
  baseURL: WORKER_API_URL,
  withCredentials: true,
});

let onSessionInvalid = null;
let handlingSessionInvalid = false;

export function isSessionInvalidError(error) {
  return error?.response?.data?.error === SESSION_INVALID;
}

export function setSessionInvalidHandler(handler) {
  onSessionInvalid = handler;
}

export function resetSessionInvalidGuard() {
  handlingSessionInvalid = false;
}

workerApi.interceptors.response.use(
  (response) => response,
  (error) => {
    if (isSessionInvalidError(error) && onSessionInvalid && !handlingSessionInvalid) {
      handlingSessionInvalid = true;
      Promise.resolve(onSessionInvalid()).catch(() => {});
    }
    return Promise.reject(error);
  },
);

export default workerApi;
