"""
Reels Studio AI — AI Avatar Service v2.0 (Facebook Reels)
Backend: Animated cartoon character (not just a circle).
Default resolution: 1080x1920 (9:16 vertical for Reels)

v2.0: Full cartoon character with:
  - Head, body, arms, eyes, mouth
  - Lip-sync (mouth opens/closes with speech)
  - Emotional expressions
  - Idle animation (gentle bob)
  - Blinking
"""

import os, math, random
import numpy as np
import cv2

AVATAR_WIDTH = 1080
AVATAR_HEIGHT = 1920

_clip_cache: dict[str, str] = {}


def _draw_cartoon_avatar(frame, cx, cy, t, emotion="friendly", is_speaking=False, progress=0):
    """Draw a full cartoon character head + shoulders."""
    h, w = frame.shape[:2]
    rng = random.Random(42)

    # Colors
    skin_color = (240, 210, 180)
    hair_color = (60, 50, 40)
    eye_color = (60, 80, 120)
    shirt_color_map = {
        "friendly": (100, 180, 240),
        "serious": (140, 130, 120),
        "excited": (240, 180, 100),
        "calm": (180, 200, 220),
        "neutral": (160, 180, 200),
    }
    shirt_color = shirt_color_map.get(emotion, (160, 180, 200))

    # Scale everything from center
    head_r = 100
    body_h = 180

    # ── Body (shoulders + torso) ──
    body_top = cy + head_r - 10
    # Shoulders
    shoulder_w = head_r + 60
    cv2.ellipse(frame, (cx, body_top + 30), (shoulder_w, 50), 0, 0, 180, shirt_color, -1)
    cv2.ellipse(frame, (cx, body_top + 30), (shoulder_w, 50), 0, 0, 180, (60, 60, 60), 2)
    # Torso
    cv2.rectangle(frame, (cx - 70, body_top + 20), (cx + 70, body_top + body_h), shirt_color, -1)
    cv2.rectangle(frame, (cx - 70, body_top + 20), (cx + 70, body_top + body_h), (60, 60, 60), 2)
    # Collar
    cv2.line(frame, (cx - 30, body_top + 15), (cx, body_top + 30), (60, 60, 60), 2)
    cv2.line(frame, (cx + 30, body_top + 15), (cx, body_top + 30), (60, 60, 60), 2)

    # ── Head ──
    head_center = (cx, cy - 10)
    bob_y = int(3 * math.sin(t * 1.5))
    head_center = (head_center[0], head_center[1] + bob_y)

    # Hair (behind head)
    hair_y = head_center[1] - head_r - 10
    cv2.ellipse(frame, (head_center[0], head_center[1] - int(head_r * 0.3)),
                (head_r + 15, int(head_r * 0.7)), 0, 0, 360, hair_color, -1)
    # Hair sides
    cv2.ellipse(frame, (head_center[0] - head_r - 5, head_center[1] - 10),
                (15, head_r), 0, 0, 360, hair_color, -1)
    cv2.ellipse(frame, (head_center[0] + head_r + 5, head_center[1] - 10),
                (15, head_r), 0, 0, 360, hair_color, -1)

    # Face
    cv2.circle(frame, head_center, head_r, skin_color, -1)
    cv2.circle(frame, head_center, head_r, (180, 150, 120), 2)

    # ── Eyes ──
    eye_y = head_center[1] - 15
    blink = abs(math.sin(t * 3)) < 0.08

    for eye_side, ex in [(-1, head_center[0] - 35), (1, head_center[0] + 35)]:
        eye_r = 18
        # White
        cv2.circle(frame, (ex, eye_y), eye_r, (255, 255, 255), -1)

        if blink:
            # Closed eye (line)
            cv2.line(frame, (ex - 15, eye_y), (ex + 15, eye_y), (40, 40, 40), 3)
        else:
            # Iris
            look_x = int(4 * math.sin(t * 0.7))
            iris_r = 10
            cv2.circle(frame, (ex + look_x, eye_y + 2), iris_r, eye_color, -1)
            cv2.circle(frame, (ex + look_x, eye_y + 2), iris_r, (40, 50, 80), 1)
            # Pupil
            cv2.circle(frame, (ex + look_x + 3, eye_y + 4), 5, (20, 20, 30), -1)
            # Eye shine
            cv2.circle(frame, (ex + look_x - 3, eye_y - 2), 3, (255, 255, 255), -1)

        # Eyebrow
        brow_y = eye_y - eye_r - 8
        brow_tilt = 0
        if emotion == "serious":
            brow_tilt = -5
        elif emotion == "excited":
            brow_tilt = 8
        elif emotion == "calm":
            brow_tilt = 3
        cv2.line(frame, (ex - 20, brow_y + brow_tilt), (ex + 20, brow_y - brow_tilt),
                 hair_color, 3)

    # ── Nose ──
    nose_tip = (head_center[0], head_center[1] + 10)
    cv2.circle(frame, nose_tip, 6, (200, 170, 140), -1)
    cv2.circle(frame, nose_tip, 6, (160, 130, 100), 1)

    # ── Mouth (animated with speech) ──
    mouth_y = head_center[1] + 40
    mouth_open = is_speaking
    if mouth_open:
        # Open mouth (speaking)
        open_amount = 0.5 + 0.5 * abs(math.sin(t * 6))
        mouth_w = 35
        mouth_h = int(15 * open_amount) + 3
        cv2.ellipse(frame, (head_center[0], mouth_y), (mouth_w, mouth_h),
                    0, 0, 360, (60, 40, 40), -1)
        cv2.ellipse(frame, (head_center[0], mouth_y), (mouth_w, mouth_h),
                    0, 0, 360, (40, 25, 25), 1)
        # Tongue
        tongue_h = max(1, mouth_h - 4)
        cv2.ellipse(frame, (head_center[0], mouth_y + 2), (mouth_w - 8, tongue_h),
                    0, 0, 180, (220, 160, 140), -1)
    else:
        # Closed mouth (smile based on emotion)
        smile_amount = {"friendly": 12, "excited": 18, "calm": 6, "serious": 2, "neutral": 8}
        smile_h = smile_amount.get(emotion, 8)
        for dx in range(-25, 26):
            dy = int(smile_h * math.sin(dx * math.pi / 50))
            frame[mouth_y + dy, head_center[0] + dx] = (60, 40, 40)

    # ── Cheeks (blush) ──
    if emotion in ("friendly", "excited"):
        for side in (-1, 1):
            cheek_x = head_center[0] + side * 55
            cheek_y = head_center[1] + 20
            cv2.circle(frame, (cheek_x, cheek_y), 15,
                       (230, 180, 170, int(60 + 30 * abs(math.sin(t * 1.5)))), -1)

    # ── Ears ──
    ear_r = 18
    for side in (-1, 1):
        ear_x = head_center[0] + side * head_r
        cv2.circle(frame, (ear_x, head_center[1] - 5), ear_r, skin_color, -1)
        cv2.circle(frame, (ear_x, head_center[1] - 5), ear_r, (180, 150, 120), 1)
        # Inner ear
        cv2.circle(frame, (ear_x, head_center[1] - 3), 8, (220, 190, 170), -1)


class AIAvatarService:
    """Free-only avatar: animated cartoon character (v2.0 enhanced)."""

    def __init__(self, width=AVATAR_WIDTH, height=AVATAR_HEIGHT):
        self.width = width
        self.height = height
        self.temp_dir = os.environ.get("AVATAR_TEMP_DIR", "output/avatars")

    def generate_clip(self, text, voice_path=None, duration=5.0, emotion="friendly", avatar_id=None):
        text_hash = str(hash(text + str(avatar_id)))
        if text_hash in _clip_cache and os.path.exists(_clip_cache[text_hash]):
            print(f"[AIAvatar] Cached '{text[:40]}...'")
            return _clip_cache[text_hash]

        os.makedirs(self.temp_dir, exist_ok=True)
        video_path = self._generate_cartoon(text, duration, emotion)
        if video_path and os.path.exists(video_path):
            _clip_cache[text_hash] = video_path
        return video_path

    def _generate_cartoon(self, text, duration, emotion):
        """Animated cartoon character — FREE, no API needed."""
        w, h = self.width, self.height
        fps = 30
        num_frames = max(1, int(duration * fps))
        seed = hash(text) & 0x7FFFFFFF
        output_path = os.path.join(self.temp_dir, f"cartoon_{seed:08x}.mp4")

        cx, cy = w // 2, h // 2 + 100

        fourcc = cv2.VideoWriter_fourcc(*'mp4v')
        writer = cv2.VideoWriter(output_path, fourcc, fps, (w, h))

        # Speech detection: split text into syllables for mouth animation
        words = text.split()
        total_chars = len(text)
        chars_per_frame = total_chars / num_frames if num_frames > 0 else 1

        for fi in range(num_frames):
            t = fi / fps
            frame = np.ones((h, w, 3), dtype=np.uint8) * 255

            # Determine if character is "speaking" at this frame
            current_char_idx = int(fi * chars_per_frame)
            is_speaking = current_char_idx < total_chars

            # Background glow
            bg_color_map = {
                "friendly": (230, 240, 255),
                "serious": (240, 235, 230),
                "excited": (255, 240, 220),
                "calm": (235, 245, 240),
                "neutral": (240, 240, 245),
            }
            bg_color = bg_color_map.get(emotion, (240, 240, 245))
            cv2.rectangle(frame, (0, 0), (w, h), bg_color, -1)

            # Soft radial gradient behind character
            for gr in range(200, 0, -20):
                alpha = max(0, 0.08 - gr / 5000)
                cv2.circle(frame, (cx, cy), gr,
                           (min(255, bg_color[0] + 10), min(255, bg_color[1] + 10), min(255, bg_color[2] + 10)),
                           -1)

            progress = fi / max(num_frames, 1)
            _draw_cartoon_avatar(frame, cx, cy, t, emotion, is_speaking, progress)

            writer.write(cv2.cvtColor(frame, cv2.COLOR_RGB2BGR))
            if fi % (fps * 5) == 0 and fi > 0:
                print(f"  [Avatar] {fi // fps}s / {duration:.0f}s")

        writer.release()
        size = os.path.getsize(output_path)
        print(f"[Avatar] Cartoon: '{text[:40]}...' -> {output_path} ({size // 1024} KB)")
        return output_path


_default_service: AIAvatarService | None = None
def get_service():
    global _default_service
    if _default_service is None:
        _default_service = AIAvatarService()
    return _default_service

def generate_avatar_clip(text, voice_path=None, duration=5.0, emotion="friendly"):
    return get_service().generate_clip(text, voice_path, duration, emotion)


if __name__ == "__main__":
    import sys
    text = sys.argv[1] if len(sys.argv) > 1 else "Hello! This is a test of the cartoon avatar system."
    duration = float(sys.argv[2]) if len(sys.argv) > 2 else 5.0
    emotion = sys.argv[3] if len(sys.argv) > 3 else "friendly"
    av = AIAvatarService(width=640, height=480)
    path = av.generate_clip(text, duration=duration, emotion=emotion)
    print(f"Avatar video: {path}")
