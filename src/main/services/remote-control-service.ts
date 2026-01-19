import { BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';

interface RemoteSession {
  peerId: string;
  isHost: boolean;
  isActive: boolean;
}

export class RemoteControlService {
  private session: RemoteSession | null = null;
  private mainWindow: BrowserWindow | null = null;
  private streamInterval: NodeJS.Timeout | null = null;

  constructor(mainWindow: BrowserWindow) {
    this.mainWindow = mainWindow;
    this.setupIpcHandlers();
  }

  private setupIpcHandlers() {
    // Generate session code and start hosting
    ipcMain.handle('remote-control:start-host', async () => {
      return await this.startHost();
    });

    // Connect to a remote session as guest
    ipcMain.handle('remote-control:connect-guest', async (_event, hostId: string) => {
      return await this.connectGuest(hostId);
    });

    // Stop the current session
    ipcMain.handle('remote-control:stop-session', async () => {
      this.stopSession();
      return { success: true };
    });

    // Get current session status
    ipcMain.handle('remote-control:get-status', async () => {
      return {
        isActive: this.session !== null,
        peerId: this.session?.peerId || null,
        isHost: this.session?.isHost || false,
      };
    });

    // Handle mouse/keyboard events from guest
    ipcMain.on('remote-control:input-event', (_event, data) => {
      this.handleInputEvent(data);
    });

    // Request screen frame
    ipcMain.handle('remote-control:get-screen-frame', async () => {
      return await this.captureScreen();
    });
  }

  private async startHost(): Promise<{ success: boolean; peerId?: string; error?: string }> {
    try {
      // Generate a unique peer ID (session code)
      const peerId = this.generateSessionCode();
      
      // Send peer creation request to renderer process
      if (this.mainWindow) {
        this.mainWindow.webContents.send('remote-control:create-host-peer', peerId);
        
        // Return immediately - actual peer creation happens in renderer
        // The renderer will handle success/failure through events
        this.session = {
          peerId: peerId,
          isHost: true,
          isActive: true,
        };
        
        return { success: true, peerId: peerId };
      }
      
      return { success: false, error: 'Main window not available' };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private async connectGuest(hostId: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Send guest connection request to renderer process
      if (this.mainWindow) {
        this.mainWindow.webContents.send('remote-control:connect-guest-peer', hostId);
        
        // Return immediately - actual connection happens in renderer
        this.session = {
          peerId: 'guest-' + Date.now(),
          isHost: false,
          isActive: true,
        };
        
        return { success: true };
      }
      
      return { success: false, error: 'Main window not available' };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private async captureScreen(): Promise<string | null> {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1920, height: 1080 },
      });

      if (sources.length > 0) {
        const primaryDisplay = screen.getPrimaryDisplay();
        const source = sources.find(s => s.display_id === primaryDisplay.id.toString()) || sources[0];
        return source.thumbnail.toDataURL();
      }
      return null;
    } catch (error) {
      console.error('Screen capture error:', error);
      return null;
    }
  }

  private async sendScreenFrame() {
    if (!this.session?.isActive || !this.session.isHost) return;

    const frame = await this.captureScreen();
    if (frame && this.mainWindow) {
      // Send frame to renderer process for peer transmission
      this.mainWindow.webContents.send('remote-control:send-frame', {
        type: 'screen-frame',
        frame,
        timestamp: Date.now(),
      });
    }
  }

  private startScreenStreaming() {
    if (this.streamInterval) {
      clearInterval(this.streamInterval);
    }

    // Stream at ~10 FPS (adjust for performance)
    this.streamInterval = setInterval(() => {
      this.sendScreenFrame();
    }, 100);
  }

  private handleInputEvent(event: any) {
    if (!this.session?.isHost) return;

    try {
      // Use Electron's native methods to simulate input
      const { type, x, y, button, key, modifiers } = event;

      if (type === 'mouseMove') {
        // Get primary display to scale coordinates
        const display = screen.getPrimaryDisplay();
        const scaledX = Math.round(x * display.scaleFactor);
        const scaledY = Math.round(y * display.scaleFactor);
        
        // Note: Electron doesn't have direct mouse control APIs
        // For production, you'd need a native module or OS-specific automation
        console.log('Mouse move:', scaledX, scaledY);
      } else if (type === 'mouseClick') {
        console.log('Mouse click:', button, 'at', x, y);
      } else if (type === 'keyPress') {
        console.log('Key press:', key, 'modifiers:', modifiers);
      }
    } catch (error) {
      console.error('Input event error:', error);
    }
  }

  private stopSession() {
    if (this.streamInterval) {
      clearInterval(this.streamInterval);
      this.streamInterval = null;
    }

    // Notify renderer to close peer connections
    if (this.mainWindow && this.session) {
      this.mainWindow.webContents.send('remote-control:stop-peer');
    }

    this.session = null;
    this.notifyWindow('remote-control:session-ended', {});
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

  private notifyWindow(channel: string, data: any) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send(channel, data);
    }
  }

  destroy() {
    this.stopSession();
  }
}
