// Remote Control Client Logic
// PeerJS is loaded via script tag in HTML
declare const Peer: any;

console.log('Remote Control script loading...');

class RemoteControlClient {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private isControlEnabled = false;
  private lastFrameTime = 0;
  private frameCount = 0;
  private fpsInterval: number | null = null;
  private peer: any = null;
  private connection: any = null;
  private isHost = false;

  constructor() {
    console.log('RemoteControlClient constructor called');
    this.init();
  }

  private init() {
    console.log('RemoteControlClient init called, document.readyState:', document.readyState);
    
    const setupComponents = () => {
      console.log('Setting up components...');
      this.setupEventListeners();
      this.setupIPCListeners();
      this.canvas = document.getElementById('screenCanvas') as HTMLCanvasElement;
      if (this.canvas) {
        this.ctx = this.canvas.getContext('2d');
        this.setupCanvasEvents();
      }
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', setupComponents);
    } else {
      // DOM is already loaded
      setupComponents();
    }
  }

  private setupEventListeners() {
    // Mode selection
    const hostBtn = document.getElementById('hostBtn');
    const guestBtn = document.getElementById('guestBtn');
    const backBtn = document.getElementById('backBtn');

    console.log('Setting up event listeners:', { hostBtn, guestBtn, backBtn });

    hostBtn?.addEventListener('click', () => {
      console.log('Host button clicked');
      this.startHostMode();
    });
    guestBtn?.addEventListener('click', () => {
      console.log('Guest button clicked');
      this.showGuestMode();
    });
    backBtn?.addEventListener('click', () => this.navigateBack());

    // Host mode
    const copyCodeBtn = document.getElementById('copyCodeBtn');
    const stopHostBtn = document.getElementById('stopHostBtn');

    copyCodeBtn?.addEventListener('click', () => this.copySessionCode());
    stopHostBtn?.addEventListener('click', () => this.stopSession());

    // Guest mode
    const connectBtn = document.getElementById('connectBtn');
    const cancelGuestBtn = document.getElementById('cancelGuestBtn');
    const disconnectBtn = document.getElementById('disconnectBtn');
    const enableControlCheckbox = document.getElementById('enableControlCheckbox') as HTMLInputElement;

    connectBtn?.addEventListener('click', () => this.connectToHost());
    cancelGuestBtn?.addEventListener('click', () => this.showModeSelection());
    disconnectBtn?.addEventListener('click', () => this.stopSession());
    enableControlCheckbox?.addEventListener('change', (e) => {
      this.isControlEnabled = (e.target as HTMLInputElement).checked;
    });

    // Enter key on input
    const hostCodeInput = document.getElementById('hostCodeInput') as HTMLInputElement;
    hostCodeInput?.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        this.connectToHost();
      }
    });
  }

  private setupIPCListeners() {
    // Listen for peer creation requests from main process
    window.remoteControlAPI.onCreateHostPeer((peerId) => {
      this.createHostPeer(peerId);
    });
    
    window.remoteControlAPI.onConnectGuestPeer((hostId) => {
      this.connectGuestPeer(hostId);
    });
    
    window.remoteControlAPI.onSendFrame((data) => {
      this.sendFrameToPeer(data);
    });
    
    window.remoteControlAPI.stopPeer(() => {
      this.stopPeer();
    });

    window.remoteControlAPI.onScreenUpdate((data) => {
      this.updateScreen(data.frame);
    });

    window.remoteControlAPI.onGuestConnected((data) => {
      this.showGuestConnected(data.guestId);
    });

    window.remoteControlAPI.onSessionEnded(() => {
      this.handleSessionEnded();
    });

    window.remoteControlAPI.onError((data) => {
      this.showError(data.message);
    });
  }

  private async startHostMode() {
    this.showSection('hostMode');
    this.showElement('waitingForGuest');
    this.hideElement('guestConnected');

    // Generate session code and show it immediately
    const peerId = this.generateSessionCode();
    const sessionCodeEl = document.getElementById('sessionCode');
    if (sessionCodeEl) {
      sessionCodeEl.textContent = peerId;
    }
    
    console.log('Creating host peer with ID:', peerId);
    
    try {
      const result = await this.createHostPeer(peerId);
      console.log('Host peer creation result:', result);

      if (result.success && result.peerId) {
        // Update with actual peer ID if different
        if (sessionCodeEl && result.peerId !== peerId) {
          sessionCodeEl.textContent = result.peerId;
        }
        // Also notify main process that session started
        window.remoteControlAPI.startHost();
      } else {
        console.error('Failed to create host peer:', result.error);
        this.showError(result.error || 'Failed to start host session');
        this.showModeSelection();
      }
    } catch (err: any) {
      console.error('Exception creating host peer:', err);
      this.showError(err.message || 'Failed to start host session');
      this.showModeSelection();
    }
  }

  private showGuestMode() {
    this.showSection('guestMode');
    const hostCodeInput = document.getElementById('hostCodeInput') as HTMLInputElement;
    if (hostCodeInput) {
      hostCodeInput.value = '';
      hostCodeInput.focus();
    }
  }

  private async connectToHost() {
    const hostCodeInput = document.getElementById('hostCodeInput') as HTMLInputElement;
    const hostCode = hostCodeInput?.value.trim().toUpperCase();

    if (!hostCode || hostCode.length !== 8) {
      this.showError('Please enter a valid 8-character session code');
      return;
    }

    const connectBtn = document.getElementById('connectBtn') as HTMLButtonElement;
    if (connectBtn) {
      connectBtn.disabled = true;
      connectBtn.textContent = 'Connecting...';
    }

    // Create guest peer directly in renderer
    const result = await this.connectGuestPeer(hostCode);

    if (result.success) {
      this.showElement('remoteScreen');
      this.hideElement('guestMode .status-card');
      this.startFPSCounter();
      // Also notify main process that connection started
      window.remoteControlAPI.connectGuest(hostCode);
    } else {
      this.showError(result.error || 'Failed to connect to host');
      if (connectBtn) {
        connectBtn.disabled = false;
        connectBtn.textContent = 'Connect';
      }
    }
  }

  private async stopSession() {
    // Clean up peer connections first
    this.stopPeer();
    
    // Then notify main process
    await window.remoteControlAPI.stopSession();
    this.showModeSelection();
    this.stopFPSCounter();
  }

  private updateScreen(frameDataUrl: string) {
    if (!this.canvas || !this.ctx) return;

    const img = new Image();
    img.onload = () => {
      if (this.canvas && this.ctx) {
        this.canvas.width = img.width;
        this.canvas.height = img.height;
        this.ctx.drawImage(img, 0, 0);
        this.hideElement('loadingScreen');
        this.frameCount++;
      }
    };
    img.src = frameDataUrl;
  }

  private setupCanvasEvents() {
    if (!this.canvas) return;

    this.canvas.addEventListener('mousemove', (e) => {
      if (!this.isControlEnabled) return;
      this.sendInputEvent({
        type: 'mouseMove',
        x: e.offsetX / this.canvas!.width,
        y: e.offsetY / this.canvas!.height,
      });
    });

    this.canvas.addEventListener('click', (e) => {
      if (!this.isControlEnabled) return;
      this.sendInputEvent({
        type: 'mouseClick',
        button: 'left',
        x: e.offsetX / this.canvas!.width,
        y: e.offsetY / this.canvas!.height,
      });
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.isControlEnabled) return;
      this.sendInputEvent({
        type: 'mouseClick',
        button: 'right',
        x: e.offsetX / this.canvas!.width,
        y: e.offsetY / this.canvas!.height,
      });
    });

    document.addEventListener('keydown', (e) => {
      if (!this.isControlEnabled) return;
      this.sendInputEvent({
        type: 'keyPress',
        key: e.key,
        keyCode: e.keyCode,
        modifiers: {
          ctrl: e.ctrlKey,
          shift: e.shiftKey,
          alt: e.altKey,
          meta: e.metaKey,
        },
      });
    });
  }

  private sendInputEvent(event: any) {
    window.remoteControlAPI.sendInputEvent(event);
  }

  private copySessionCode() {
    const codeEl = document.getElementById('sessionCode');
    if (codeEl) {
      const code = codeEl.textContent || '';
      navigator.clipboard.writeText(code).then(() => {
        const copyBtn = document.getElementById('copyCodeBtn');
        if (copyBtn) {
          copyBtn.textContent = '✅';
          setTimeout(() => {
            copyBtn.textContent = '📋';
          }, 2000);
        }
      });
    }
  }

  private showGuestConnected(guestId: string) {
    this.hideElement('waitingForGuest');
    this.showElement('guestConnected');
    const guestIdEl = document.getElementById('guestId');
    if (guestIdEl) {
      guestIdEl.textContent = guestId;
    }
  }

  private handleSessionEnded() {
    this.showError('Session ended');
    setTimeout(() => {
      this.showModeSelection();
    }, 2000);
  }

  private startFPSCounter() {
    this.frameCount = 0;
    this.fpsInterval = setInterval(() => {
      const fpsDisplay = document.getElementById('fpsDisplay');
      if (fpsDisplay) {
        fpsDisplay.textContent = this.frameCount.toString();
      }
      this.frameCount = 0;
    }, 1000);
  }

  private stopFPSCounter() {
    if (this.fpsInterval) {
      clearInterval(this.fpsInterval);
      this.fpsInterval = null;
    }
  }

  private showSection(sectionId: string) {
    const sections = ['modeSelection', 'hostMode', 'guestMode'];
    sections.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        if (id === sectionId) {
          el.classList.remove('hidden');
        } else {
          el.classList.add('hidden');
        }
      }
    });
  }

  private showModeSelection() {
    this.showSection('modeSelection');
    this.hideElement('remoteScreen');
    this.hideError();
    this.stopFPSCounter();
  }

  private showElement(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.remove('hidden');
    }
  }

  private hideElement(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add('hidden');
    }
  }

  // Peer connection management methods
  private async createHostPeer(peerId: string): Promise<{ success: boolean; peerId?: string; error?: string }> {
    try {
      this.peer = new Peer(peerId, {
        host: 'peerjs.com',
        port: 443,
        secure: true,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
          ],
        },
      });

      return new Promise((resolve) => {
        this.peer!.on('open', (id: any) => {
          console.log('Host peer opened with ID:', id);
          this.isHost = true;
          
          // Listen for incoming connections
          this.peer!.on('connection', (conn: any) => {
            console.log('Guest connected:', conn.peer);
            this.connection = conn;
            this.handleGuestConnection(conn);
          });

          this.peer!.on('error', (error: any) => {
            console.error('Peer error:', error);
          });

          resolve({ success: true, peerId: id });
        });

        this.peer!.on('error', (error: any) => {
          console.error('Failed to create peer:', error);
          resolve({ success: false, error: error.message });
        });
      });
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private async connectGuestPeer(hostId: string): Promise<{ success: boolean; peerId?: string; error?: string }> {
    try {
      this.peer = new Peer({
        host: 'peerjs.com',
        port: 443,
        secure: true,
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:global.stun.twilio.com:3478' },
          ],
        },
      });

      return new Promise((resolve) => {
        this.peer!.on('open', (id: any) => {
          console.log('Guest peer opened with ID:', id);
          this.isHost = false;

          // Connect to host
          this.connection = this.peer!.connect(hostId, { reliable: true });

          this.connection.on('open', () => {
            console.log('Connected to host:', hostId);

            // Listen for screen data from host
            this.connection!.on('data', (data: any) => {
              if (data.type === 'screen-frame') {
                this.updateScreen(data.frame);
              } else if (data.type === 'cursor-position') {
                // Handle cursor updates
              }
            });

            this.connection!.on('close', () => {
              console.log('Connection closed');
              this.stopPeer();
            });

            resolve({ success: true, peerId: id });
          });

          this.connection.on('error', (error: any) => {
            console.error('Connection error:', error);
            resolve({ success: false, error: error.message });
          });
        });

        this.peer!.on('error', (error: any) => {
          console.error('Failed to create guest peer:', error);
          resolve({ success: false, error: error.message });
        });
      });
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private handleGuestConnection(conn: any) {
    // Show guest connected in UI
    this.showGuestConnected(conn.peer);
    
    conn.on('data', (data: any) => {
      if (data.type === 'input-event') {
        // Forward input events to main process
        window.remoteControlAPI.sendInputEvent(data.event);
      } else if (data.type === 'request-frame') {
        // Request screen frame from main process
        window.remoteControlAPI.getScreenFrame();
      }
    });

    conn.on('close', () => {
      console.log('Guest disconnected');
      this.connection = null;
      this.handleSessionEnded();
    });
  }

  private sendFrameToPeer(data: any) {
    if (this.connection && this.isHost) {
      this.connection.send(data);
    }
  }

  private stopPeer() {
    if (this.connection) {
      this.connection.close();
      this.connection = null;
    }
    
    if (this.peer) {
      this.peer.destroy();
      this.peer = null;
    }
    
    this.isHost = false;
  }

  private generateSessionCode(): string {
    // Generate 8-character alphanumeric code
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excluding similar looking chars
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  private showError(message: string) {
    const errorDisplay = document.getElementById('errorDisplay');
    const errorText = document.getElementById('errorText');
    if (errorDisplay && errorText) {
      errorText.textContent = message;
      errorDisplay.classList.remove('hidden');
      setTimeout(() => this.hideError(), 5000);
    }
  }

  private hideError() {
    const errorDisplay = document.getElementById('errorDisplay');
    if (errorDisplay) {
      errorDisplay.classList.add('hidden');
    }
  }

  private navigateBack() {
    window.remoteControlAPI.navigateToChat();
  }
}

// Initialize the client
console.log('Initializing RemoteControlClient...');
new RemoteControlClient();
