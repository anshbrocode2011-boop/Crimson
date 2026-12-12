export type Sentiment =
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'happy'
  | 'curious'
  | 'surprised'
  | 'gentle'
  | 'sleepy';

export type ThemeMode = 'light' | 'celestial';

export interface UserProfile {
  name: string;
  preferredTitle: string;
  tone: 'playful' | 'calm' | 'enthusiastic' | 'direct';
  interests: string[];
  customNotes: string;
}

export interface AssistantSettings {
  theme: ThemeMode;
}

export interface AssistantResponse {
  reply: string;
  sentiment: Sentiment;
  audioWavBase64?: string;
  source: 'gemini' | 'offline';
  timestamp: number;
}

export interface EncryptedPackage {
  iv: string;
  salt: string;
  ciphertext: string;
  version: number;
}
