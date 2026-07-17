import animator
animator.enable_advanced(True, True)
import tempfile
from pathlib import Path
d = tempfile.mkdtemp()
nar = "A person writing daily goals in a notebook at a wooden desk, motivated and focused, sunny morning"
v = animator.render_visualization(None, None, None, d, 5.0, description="", narration=nar)
print("RENDERED", v)
