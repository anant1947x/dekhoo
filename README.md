# Spider Web & Dust

Load this folder as an unpacked extension in Chrome developer mode. After editing, reload the extension at `chrome://extensions` and refresh the page. There is no build step.

Set **Days before webs** to **0** to see the scene on every page load. The default is seven days of inactivity. The extension stores visit timestamps and preferences locally. Clearing history removes the visit records.

## Interactions

- One giant orb-weaver descends and retreats before the normal spiders enter. **Advanced Settings → Visual → Replay intro** runs it in the preview.
- Tap near a spider to startle it. Tap twice in the same area within 420 ms to provoke a lunge. Moving the cursor or clicking far away leaves the spiders alone. Page links and controls still work.
- The spiders weave, patrol, jump on safety lines, avoid each other and hunt flies. Auto count follows density from one to four spiders. Pick a count from one to six to override it.
- **Brush** captures the pointer while cleaning. Use **Done** or **Esc** to return to the page. **Sweep** cleans the whole viewport.
- Reduced motion skips the intro and keeps the spiders still. WebGL 2 provides the detailed shading. A simpler canvas renderer is available if WebGL is disabled.

Run `node --test` for deterministic simulation, settings and visit tracking tests.
