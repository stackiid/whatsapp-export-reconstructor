# WhatsApp Export Reconstructor 10.4.0

21 December 2026 · Independent, local chat reader

[Compare the six chat layouts](phase-10.4-comparison.html). Select a screenshot to enlarge it. The examples use fictional messages and generated media.

## What changed

**Photos.** The old message could stretch to 620 px while the image stopped growing at 420 px tall. That left wide strips of empty space on either side of portraits. The reader now measures the picture and sizes the bubble around it. The desktop example shows a 194 px picture in a 200 px bubble. A caption wraps at the picture width. On an uncaptioned photo the time sits over a shaded lower edge. Tap the image to inspect the original framing, including the edges of unusually wide or tall pictures.

**Video.** The old player waited for a click before it read the video. As a linked video approaches the visible part of the chat, the reader now loads a paused frame from the local attachment. Tap the centre to play from the beginning. The upper corners open the viewer and download the unchanged original. The lower edge shows duration and message time. During inline playback, native controls handle seeking, volume and full screen where supported. The close button returns to a paused preview.

**Stickers.** A standalone sticker floats directly over the wallpaper, with a separate time chip. The transparent square is 32% of the viewport width, limited to 104–136 px. It measures 125 px on a 390 px phone. The reader recognises WebP sticker labels including STI, STK and STICKER. It keeps ordinary WebP photos in regular frames.

**Voice notes.** The play and pause control, timeline, time, speed and original download are in the message. Drag to seek or use the keyboard. Change speed between 1×, 1.5× and 2×. Tap the avatar to open the larger player. A microphone identifies voice recordings. The silhouette is a placeholder because chat exports do not supply profile photos. Starting another inline recording pauses the first.

## Privacy and playback

Files stay in the existing local import pipeline. Previews use temporary browser object URLs and release them outside the nearby chat region. Automatic preview failures leave the attachment match and export counts intact. The original file remains available if it can be read from the archive. Nothing in this release uploads a chat to generate a thumbnail or a waveform.

The waveform uses 56 groups of decoded audio samples from all channels. The reader limits this extra work to recordings of up to two minutes and 4 MiB. A plain seek bar is used for silence, longer files, or unavailable waveform decoding. Ogg Opus loads locally far enough for WebKit to read its duration before playback.

## Verification

- A fresh install from the lockfile succeeded. TypeScript, lint and the dependency notice check completed. The linter still reports non-blocking warnings. The unit suite passed 409 tests and skipped four opt-in benchmarks.
- The clean production build passed 15 media checks across five Playwright profiles. Mobile Chromium, mobile WebKit, desktop Chromium, Firefox and desktop WebKit each passed the photo and sticker layout, paused video preview and Opus duration tests. The video test samples a real frame and compares the original download byte for byte on supported engines.
- A separate offline check at 320 × 710 used a generated 63.8 MiB H.264 MP4 and a 12-second Ogg Opus recording. Chromium and WebKit both showed a paused frame at 0.12 seconds, played the clip and returned to the preview. Both showed 56 waveform bars. The tested actions caused no HTTP requests after the page loaded and neither media row overflowed.
- The wider Chromium project-path run passed 74 cases. A fixture rename during that run broke test discovery for one media case and left its companion unrun. The affected file was rerun from the clean checkout with all three of its final cases passing in each of the five profiles. The counts come from separate runs.
- The JSON and TXT export test passed in all five profiles after automatic preview errors were separated from attachment matches. The regression fixture keeps four matches even though two media samples cannot be decoded.
- Every image in the offline comparison opened at both 360 and 1280 px. The viewer made no remote requests.
- Six additional production checks passed in desktop Chromium and WebKit. They cover the inline and full voice players, failed video downloads, JSON and TXT export, and reloading a renamed TXT with a locally selected JPEG while saving only the transcript.
- The Pages verifier reported zero errors and zero warnings. The nine files from the clean install and the second production build matched byte for byte.

## Scope

The visual checks use browser profiles and synthetic fixtures. No physical phone or personal export was tested. Video and audio playback depend on the codecs available on the device. A still frame may be dark if the original clip starts dark. This update changes the chat reader. Standalone exported documents keep their existing formats. No live deployment or remote repository change was made.
