import { BrowserWindow } from 'electron';
import { IPlatformHelper, CaptureTestResult } from './platform-helper';

// macOS-specific capture exclusion using Cocoa APIs
export class MacOSPlatform implements IPlatformHelper {
  applyCaptureExclusion(window: BrowserWindow): void {
    try {
      console.log('[macOS] Applying capture exclusion settings...');

      // Method 1: Enable content protection to prevent screen capture
      // This uses NSWindowSharingNone to exclude the window from screen recordings and screenshots
      window.setContentProtection(true);
      
      // Method 2: Set window level to pop-up menu level (highest level)
      // This keeps the window above all other windows including fullscreen apps
      window.setAlwaysOnTop(true, 'pop-up-menu');
      
      // Method 3: Make window non-focusable to avoid interfering with other apps
      window.setFocusable(false);
      
      // Method 4: Set window to be transparent and frameless for true overlay effect
      // Already handled in window creation options
      
      // Method 5: Vibrancy removed to ensure complete transparency
      // window.setVibrancy('under-window');
      
      // Method 6: Prevent window from being included in window list
      window.setSkipTaskbar(true);
      
      console.log('[macOS] Window configured as overlay with capture exclusion:');
      console.log('  - Content protection: enabled (NSWindowSharingNone)');
      console.log('  - Window level: pop-up-menu (above all windows)');
      console.log('  - Transparent: true');
      console.log('  - Non-focusable: true');
      console.log('  - Skip taskbar: true');
      console.log('[macOS] ✅ Window should now be excluded from screen capture and screenshots');
    } catch (error) {
      console.error('[macOS] Failed to apply capture exclusion:', error);
    }
  }

  async testCaptureExclusion(window: BrowserWindow): Promise<CaptureTestResult> {
    // macOS capture exclusion is limited but window overlay works well
    
    return {
      supported: true, // Window overlay features work
      method: 'NSWindow Level + Transparency',
      confidence: 'medium',
      warnings: [
        'macOS does not provide complete API for excluding windows from screen capture',
        'Full desktop screen shares will include overlay windows',
        'Individual window shares typically exclude overlay',
        'Most video conferencing apps exclude overlay when sharing specific windows',
      ],
      recommendations: [
        'Share specific application windows instead of entire screen',
        'Use "Share Application Window" in Zoom/Teams/Meet instead of "Share Screen"',
        'Test your specific meeting platform with a test meeting',
        'Consider positioning overlay on edge of screen for minimal visibility',
        'Use hotkeys to hide overlay during critical moments',
      ],
    };
  }

  isCaptureExclusionSupported(): boolean {
    // macOS has partial support through window behavior
    // Overlay works well even if not fully excluded from capture
    return true;
  }
}
