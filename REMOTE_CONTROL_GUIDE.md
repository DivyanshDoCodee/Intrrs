# Remote Desktop Control Feature

## Overview
The Remote Desktop Control feature allows two users to connect and share screen control similar to TeamViewer. One user hosts a session and shares a session code, while another user joins using that code to view and optionally control the host's screen.

## Features

### 🏠 Host Mode
- Generate unique 8-character session codes
- Share screen with remote guests
- Real-time screen streaming (~10 FPS)
- See when guests connect/disconnect
- Stop session anytime

### 🔌 Guest Mode  
- Connect using session code
- View host's screen in real-time
- Toggle remote control on/off
- Send mouse and keyboard input to host
- FPS counter for connection quality
- Disconnect anytime

### 🔒 Security
- Peer-to-peer WebRTC connections
- Session codes are randomly generated
- Uses STUN servers for NAT traversal
- Host has full control to stop session

## How to Use

### Starting a Host Session

1. Click the **Remote Desktop Control** button (🖥️) in the main IntraView window
2. Click **"Host Session"**
3. A unique 8-character session code will be generated
4. Click the copy button (📋) to copy the code
5. Share this code with the person who wants to connect
6. Wait for them to connect
7. Once connected, your screen will be streamed to them
8. Click **"Stop Hosting"** to end the session

### Joining a Host Session

1. Click the **Remote Desktop Control** button (🖥️) in the main IntraView window
2. Click **"Join Session"**
3. Enter the 8-character session code provided by the host
4. Click **"Connect"**
5. You'll see the host's screen once connected
6. Check **"Enable Remote Control"** to send input to the host
7. Click **"Disconnect"** to leave the session

## Technical Architecture

### Components

1. **RemoteControlService** (`src/main/services/remote-control-service.ts`)
   - Manages peer connections using PeerJS
   - Handles screen capture using Electron's desktopCapturer
   - Processes remote input events
   - Maintains WebRTC connections

2. **Remote Control UI** (`src/renderer/remote-control.html/css/ts`)
   - User interface for host and guest modes
   - Canvas rendering for remote screen display
   - Session code input and display
   - Connection status indicators

3. **IPC Communication**
   - Main process handlers for remote control operations
   - Event notifications for connection status
   - Screen frame transmission

### Dependencies

- **peerjs**: WebRTC signaling and peer connection management
- **simple-peer**: Alternative peer connection library (fallback)
- Electron APIs: desktopCapturer, screen, ipcMain

### Network Architecture

```
Host                          PeerJS Server                    Guest
 |                                  |                             |
 |-- Generate Session Code -------->|                             |
 |                                  |                             |
 |                                  |<---- Connect with Code -----|
 |                                  |                             |
 |<---- Establish P2P Connection (WebRTC) -------------------->|
 |                                                               |
 |==== Screen Frames =========================================>|
 |<==== Input Events (Mouse/Keyboard) ======================|
```

### Session Code Format
- 8 alphanumeric characters
- Uppercase only
- Excludes similar-looking characters (I, 1, O, 0)
- Example: `A3K7M9P2`

## Performance

### Screen Streaming
- Target: ~10 FPS (configurable)
- Resolution: Captures at 1920x1080, scaled to fit canvas
- Format: Base64-encoded PNG images
- Bandwidth: ~500 KB/s to 2 MB/s depending on screen content

### Latency
- P2P connection: 50-200ms typical
- Input response: Near real-time with WebRTC
- Factors: Network quality, geographic distance

## Limitations & Future Improvements

### Current Limitations
1. **Input Control**: Uses Electron APIs which have limited OS-level input simulation
   - Mouse and keyboard events are logged but not fully simulated on macOS
   - Full implementation would require native modules (robotjs had build issues)

2. **Performance**: 
   - 10 FPS is suitable for remote support but not smooth desktop usage
   - Large screen content can increase bandwidth

3. **Single Guest**: Currently supports one guest per host session

### Future Enhancements
1. **Native Input Control**
   - Integrate working robotjs or alternative (nut-js, node-mac-mouse)
   - Platform-specific input automation

2. **Improved Streaming**
   - H.264 video encoding for better performance
   - Adaptive quality based on bandwidth
   - Region-based updates (only changed areas)

3. **Multi-Guest Support**
   - Allow multiple guests to view
   - Permission levels (view-only, full control)

4. **Additional Features**
   - File transfer between host/guest
   - Clipboard synchronization  
   - Chat during session
   - Session recording
   - Audio streaming

5. **Security Enhancements**
   - Password-protected sessions
   - End-to-end encryption
   - Time-limited session codes
   - Whitelist/blacklist

## Troubleshooting

### Connection Issues

**Problem**: Can't connect to host
- Verify the session code is correct (8 characters)
- Check both devices have internet connection
- Firewall may be blocking WebRTC (UDP ports)
- Try again - PeerJS server might be temporarily unavailable

**Problem**: Screen not updating
- Check network connection quality
- Lower FPS if bandwidth is limited
- Refresh the session

**Problem**: Input not working
- Ensure "Enable Remote Control" is checked
- Note: Full input control requires additional native modules
- Current implementation logs events but may not simulate all actions

### Performance Issues

**Problem**: Laggy screen updates
- Reduce window size
- Close unnecessary applications on both machines
- Check network bandwidth

**Problem**: High CPU usage
- Screen capture can be intensive
- Consider lowering streaming FPS in the service

## API Reference

### IPC Handlers

```typescript
// Start hosting a session
ipcMain.handle('remote-control:start-host') 
  => { success: boolean; peerId?: string; error?: string }

// Connect as guest
ipcMain.handle('remote-control:connect-guest', hostId: string)
  => { success: boolean; error?: string }

// Stop current session
ipcMain.handle('remote-control:stop-session')
  => { success: boolean }

// Get session status
ipcMain.handle('remote-control:get-status')
  => { isActive: boolean; peerId: string | null; isHost: boolean }

// Get screen frame
ipcMain.handle('remote-control:get-screen-frame')
  => string | null  // Base64 image data URL
```

### Events

```typescript
// Screen frame update (sent to guest)
'remote-control:screen-update' => { frame: string }

// Guest connected to host
'remote-control:guest-connected' => { guestId: string }

// Session ended
'remote-control:session-ended' => {}

// Error occurred
'remote-control:error' => { message: string }
```

## Testing

### Local Testing
1. Build and run two instances of IntraView on different machines (or VMs)
2. Start host on one machine
3. Connect as guest from the other using the session code
4. Verify screen is visible and updates
5. Test remote control toggle

### Network Testing
- Test on same network (LAN)
- Test over internet (different networks)
- Test with VPN connections
- Monitor bandwidth usage

## Code Structure

```
src/
├── main/
│   └── services/
│       └── remote-control-service.ts    # Core service logic
├── renderer/
│   ├── remote-control.html              # UI structure
│   ├── remote-control.css               # Styling
│   └── remote-control.ts                # Client-side logic
└── preload/
    └── preload.ts                       # IPC bridge (remoteControlAPI)
```

## Development Notes

### Adding Full Input Control

To add full mouse/keyboard control on macOS, you'll need:

```bash
# Option 1: Try robotjs with latest dependencies
npm install robotjs

# Option 2: Use nut.js (more modern, better maintained)
npm install @nut-tree/nut-js

# Option 3: Use node-mac-mouse and node-mac-keyboard
npm install node-mac-mouse node-mac-keyboard
```

Then update `handleInputEvent()` in `remote-control-service.ts` to use the chosen library.

### Adjusting Stream Quality

In `remote-control-service.ts`, line ~208:

```typescript
// Current: ~10 FPS
this.streamInterval = setInterval(() => {
  this.sendScreenFrame();
}, 100);  // Change this value: 100ms = 10 FPS, 50ms = 20 FPS
```

### Using Custom PeerJS Server

Replace the PeerJS configuration in `startHost()` and `connectGuest()`:

```typescript
const peer = new Peer(peerId, {
  host: 'your-peerjs-server.com',  // Your server
  port: 9000,                       // Your port
  path: '/myapp',                   // Your path
  secure: true,
});
```

## License

Part of IntraView - Developed by Divyansh, Kartik, Sujay
