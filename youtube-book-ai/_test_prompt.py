from image_generator import build_prompt

# Simulasi plan seperti di pipeline asli (vis_description terisi dari narration)
vis = ("A person writing daily goals in a notebook at a wooden desk, motivated and focused, "
       "sunny morning light through a window, cozy home office, they feel the power of clarity "
       "and purpose. This is the core idea: you must know exactly what you want before the "
       "universe can help you get there. Start with a small visible target.")

theme = "workspace"
palette = "warm_orange"
atmos = "indoor_warm"

prompt = build_prompt(vis, theme, palette, atmos, cartoon=True)
print("PROMPT:", prompt)
print("LEN CHARS:", len(prompt))
# rough token estimate: ~4 chars/token
print("EST TOKENS:", len(prompt) // 4)
