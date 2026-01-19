// Remote Control Client Logic

class RemoteControlClient {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private isControlEnabled = false;
  private lastFrameTime = 0;
  private frameCount = 0;
  private fpsInterval: number | null = null;

  constructor() {
    this.init();
  }

  private init() {
    document.addEventListener('DOMContentLoaded', () => {
      this.setupEventListeners();
      this.setupIPCListeners();
      this.canvas = document.getElementById('screenCanvas') as HTMLCanvasElement;
      if (this.canvas) {
        this.ctx = this.canvas.getContext('2d');
        this.setupCanvasEvents();
      }
    });
  }

  private setupEventListeners() {
    // Mode selection
    const hostBtn = document.getElementById('hostBtn');
    const guestBtn = document.getElementById('guestBtn');
    const backBtn = document.getElementById('backBtn');

    hostBtn?.addEventListener('click', () => this.startHostMode());
    guestBtn?.addEventListener('click', () => this.showGuestMode());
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

    const result = await window.remoteControlAPI.startHost();

    if (result.success && result.peerId) {
      const sessionCodeEl = document.getElementById('sessionCode');
      if (sessionCodeEl) {
        sessionCodeEl.textContent = result.peerId;
      }
    } else {
      this.showError(result.error || 'Failed to start host session');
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

    const result = await window.remoteControlAPI.connectGuest(hostCode);

    if (result.success) {
      this.showElement('remoteScreen');
      this.hideElement('guestMode .status-card');
      this.startFPSCounter();
    } else {
      this.showError(result.error || 'Failed to connect to host');
      if (connectBtn) {
        connectBtn.disabled = false;
        connectBtn.textContent = 'Connect';
      }
    }
  }

  private async stopSession() {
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
new RemoteControlClient();
