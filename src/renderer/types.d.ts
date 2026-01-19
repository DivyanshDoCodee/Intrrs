interface MessageContent {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: {
    url: string;
  };
}

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string | MessageContent[];
}

interface DocumentSummary {
  id: string;
  name: string;
  uploadedAt: string;
  chunkCount: number;
  fileType: string;
}

interface ElectronAPI {
  chat: {
    sendMessage: (message: string | MessageContent[], history: Message[]) => Promise<string>;
  };
  settings: {
    get: () => Promise<{ apiKey?: string; model?: string }>;
    set: (settings: { apiKey?: string; model?: string }) => Promise<void>;
  };
  window: {
    openSettings: () => Promise<void>;
    openRemoteControl: () => Promise<void>;
    close: () => Promise<void>;
    setIgnoreMouseEvents: (ignore: boolean) => Promise<void>;
  };
  overlay: {
    toggle: () => Promise<void>;
    show: () => Promise<void>;
    hide: () => Promise<void>;
    updateText: (text: string) => Promise<void>;
    isReady: () => Promise<boolean>;
  };
  documents: {
    upload: () => Promise<DocumentSummary | null>;
    ingest: (filePath: string) => Promise<DocumentSummary>;
    list: () => Promise<DocumentSummary[]>;
    delete: (documentId: string) => Promise<boolean>;
    clear: () => Promise<boolean>;
  };
  screenshot: {
    onCaptured: (callback: () => void) => void;
    onImageReady: (callback: (data: { imageDataUrl: string }) => void) => void;
    onTextExtracted: (callback: (data: { text: string; confidence?: number }) => void) => void;
    onError: (callback: (error: string) => void) => void;
    onProcessing: (callback: (isProcessing: boolean) => void) => void;
  };
}

interface RemoteControlAPI {
  startHost: () => Promise<{ success: boolean; peerId?: string; error?: string }>;
  connectGuest: (hostId: string) => Promise<{ success: boolean; error?: string }>;
  stopSession: () => Promise<{ success: boolean }>;
  getStatus: () => Promise<{ isActive: boolean; peerId: string | null; isHost: boolean }>;
  getScreenFrame: () => Promise<string | null>;
  onScreenUpdate: (callback: (data: { frame: string }) => void) => void;
  onCursorUpdate: (callback: (data: any) => void) => void;
  onGuestConnected: (callback: (data: { guestId: string }) => void) => void;
  onSessionEnded: (callback: () => void) => void;
  onError: (callback: (data: { message: string }) => void) => void;
  sendInputEvent: (event: any) => void;
  navigateToChat: () => void;
  // Peer management events
  onSendFrame: (callback: (data: any) => void) => void;
  onCreateHostPeer: (callback: (peerId: string) => void) => void;
  onConnectGuestPeer: (callback: (hostId: string) => void) => void;
  stopPeer: (callback: () => void) => void;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
    remoteControlAPI: RemoteControlAPI;
  }
}

export {};
