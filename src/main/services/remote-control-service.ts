import { BrowserWindow, desktopCapturer, ipcMain, screen } from 'electron';
import Peer, { DataConnection } from 'peerjs';

interface RemoteSession {
  peerId: string;
  isHost: boolean;
  connection: DataConnection | null;
  peer: Peer | null;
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

      // Create PeerJS instance
      const peer = new Peer(peerId, {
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
        peer.on('open', (id) => {
          console.log('Host peer opened with ID:', id);
          this.session = {
            peerId: id,
            isHost: true,
            connection: null,
            peer,
          };

          // Listen for incoming connections
          peer.on('connection', (conn) => {
            console.log('Guest connected:', conn.peer);
            this.handleGuestConnection(conn);
          });

          peer.on('error', (error) => {
            console.error('Peer error:', error);
            this.notifyWindow('remote-control:error', { message: error.message });
          });

          resolve({ success: true, peerId: id });
        });

        peer.on('error', (error) => {
          console.error('Failed to create peer:', error);
          resolve({ success: false, error: error.message });
        });
      });
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private async connectGuest(hostId: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Create PeerJS instance for guest
      const peer = new Peer({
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
        peer.on('open', (id) => {
          console.log('Guest peer opened with ID:', id);

          // Connect to host
          const conn = peer.connect(hostId, { reliable: true });

          conn.on('open', () => {
            console.log('Connected to host:', hostId);
            this.session = {
              peerId: id,
              isHost: false,
              connection: conn,
              peer,
            };

            // Listen for screen data from host
            conn.on('data', (data: any) => {
              if (data.type === 'screen-frame') {
                this.notifyWindow('remote-control:screen-update', { frame: data.frame });
              } else if (data.type === 'cursor-position') {
                this.notifyWindow('remote-control:cursor-update', data);
              }
            });

            conn.on('close', () => {
              console.log('Connection closed');
              this.stopSession();
              this.notifyWindow('remote-control:session-ended', {});
            });

            resolve({ success: true });
          });

          conn.on('error', (error) => {
            console.error('Connection error:', error);
            resolve({ success: false, error: error.message });
          });
        });

        peer.on('error', (error) => {
          console.error('Failed to create guest peer:', error);
          resolve({ success: false, error: error.message });
        });
      });
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  }

  private handleGuestConnection(conn: DataConnection) {
    if (this.session) {
      this.session.connection = conn;
    }

    conn.on('data', (data: any) => {
      if (data.type === 'input-event') {
        // Handle remote input from guest
        this.handleInputEvent(data.event);
      } else if (data.type === 'request-frame') {
        // Send screen frame to guest
        this.sendScreenFrame();
      }
    });

    conn.on('close', () => {
      console.log('Guest disconnected');
      this.stopSession();
      this.notifyWindow('remote-control:session-ended', {});
    });

    // Notify renderer that guest connected
    this.notifyWindow('remote-control:guest-connected', { guestId: conn.peer });

    // Start streaming screen to guest
    this.startScreenStreaming();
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
    if (!this.session?.connection || !this.session.isHost) return;

    const frame = await this.captureScreen();
    if (frame) {
      this.session.connection.send({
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

    if (this.session?.connection) {
      this.session.connection.close();
    }

    if (this.session?.peer) {
      this.session.peer.destroy();
    }

    this.session = null;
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
