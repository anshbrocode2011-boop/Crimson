import { EncryptedPackage } from '../types/assistant';

// Master derivation salt & parameters
const PBKDF2_ITERATIONS = 100000;
const DEVICE_KEY_STORAGE = 'lua_device_crypto_seed_v1';

// Helper to convert ArrayBuffer to Base64
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

// Helper to convert Base64 to Uint8Array
function base64ToBuffer(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Retrieve or generate persistent hardware/device seed for zero-configuration AES-256
export function getDeviceEntropy(): string {
  let seed = localStorage.getItem(DEVICE_KEY_STORAGE);
  if (!seed) {
    const randomBytes = new Uint8Array(32);
    window.crypto.getRandomValues(randomBytes);
    seed = bufferToBase64(randomBytes.buffer);
    localStorage.setItem(DEVICE_KEY_STORAGE, seed);
  }
  return seed;
}

// Derive AES-GCM 256-bit key using PBKDF2
async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypt any JSON data with AES-256-GCM.
 */
export async function encryptData<T>(data: T, customPassphrase?: string): Promise<EncryptedPackage> {
  const passphrase = customPassphrase || getDeviceEntropy();
  const enc = new TextEncoder();
  const rawData = enc.encode(JSON.stringify(data));

  const salt = new Uint8Array(16);
  window.crypto.getRandomValues(salt);

  const iv = new Uint8Array(12);
  window.crypto.getRandomValues(iv);

  const key = await deriveKey(passphrase, salt);

  const ciphertextBuffer = await window.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv.buffer as ArrayBuffer,
    },
    key,
    rawData.buffer as ArrayBuffer
  );

  return {
    iv: bufferToBase64(iv.buffer),
    salt: bufferToBase64(salt.buffer),
    ciphertext: bufferToBase64(ciphertextBuffer),
    version: 1,
  };
}

/**
 * Decrypt AES-256-GCM payload.
 */
export async function decryptData<T>(pkg: EncryptedPackage, customPassphrase?: string): Promise<T | null> {
  try {
    const passphrase = customPassphrase || getDeviceEntropy();
    const iv = base64ToBuffer(pkg.iv);
    const salt = base64ToBuffer(pkg.salt);
    const ciphertext = base64ToBuffer(pkg.ciphertext);

    const key = await deriveKey(passphrase, salt);

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: iv.buffer as ArrayBuffer,
      },
      key,
      ciphertext.buffer as ArrayBuffer
    );

    const dec = new TextDecoder();
    const jsonStr = dec.decode(decryptedBuffer);
    return JSON.parse(jsonStr) as T;
  } catch (err) {
    console.warn('Failed to decrypt data package with key:', err);
    return null;
  }
}
