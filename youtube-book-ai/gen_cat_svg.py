"""Generate SVG cat assets for Manim SVGMobject.
Persian cat in a suit with glasses, standing upright."""

from pathlib import Path

CAT_SVG = r'''<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-200 -300 400 600" width="400" height="600">
  <defs>
    <style>
      .suit       { fill: #2c3e50; stroke: #1a1a1a; stroke-width: 3; }
      .shirt      { fill: #ffffff; stroke: #1a1a1a; stroke-width: 1.5; }
      .tie        { fill: #c0392b; stroke: #1a1a1a; stroke-width: 1.5; }
      .tie-knot   { fill: #a93226; stroke: #1a1a1a; stroke-width: 1.5; }
      .pants      { fill: #2c3e50; stroke: #1a1a1a; stroke-width: 3; }
      .shoes      { fill: #1a1a1a; stroke: #1a1a1a; stroke-width: 2; }
      .fur        { fill: #faf0e6; stroke: #1a1a1a; stroke-width: 3; }
      .fur-fluff  { fill: #faf0e6; stroke: #1a1a1a; stroke-width: 2; }
      .ear-inner  { fill: #ffb3b3; stroke: none; }
      .eye-white  { fill: #ffffff; stroke: #1a1a1a; stroke-width: 1.5; }
      .iris       { fill: #e67e22; stroke: none; }
      .pupil      { fill: #1a1a1a; stroke: none; }
      .catchlight { fill: #ffffff; stroke: none; }
      .nose       { fill: #ff6b6b; stroke: #1a1a1a; stroke-width: 1.5; }
      .glasses    { fill: none; stroke: #d4a017; stroke-width: 3; }
      .glasses-lens { fill: rgba(212,160,23,0.08); stroke: #d4a017; stroke-width: 3; }
      .whisker    { stroke: #1a1a1a; stroke-width: 1.5; fill: none; }
      .tail       { fill: none; stroke: #faf0e6; stroke-width: 12; stroke-linecap: round; }
      .tail-outline { fill: none; stroke: #1a1a1a; stroke-width: 14; stroke-linecap: round; }
      .belt       { fill: #1a1a1a; stroke: none; }
      .button     { fill: #f1c40f; stroke: #d4ac0d; stroke-width: 1; }
      .pocket-sq  { fill: #e74c3c; stroke: #1a1a1a; stroke-width: 1; }
      .lapel      { fill: #34495e; stroke: #1a1a1a; stroke-width: 1.5; }
    </style>
  </defs>

  <!-- TAIL (behind body, peeking out from left) -->
  <g id="tail">
    <path class="tail-outline" d="M -80,-10 Q -140,-40 -120,-130 Q -110,-170 -80,-160" />
    <path class="tail" d="M -80,-10 Q -140,-40 -120,-130 Q -110,-170 -80,-160" />
  </g>

  <!-- BACK LEGS (standing upright) -->
  <g id="back-legs">
    <!-- Left leg -->
    <path class="pants" d="M -55,80 L -65,200 L -40,200 L -30,80 Z" />
    <!-- Right leg -->
    <path class="pants" d="M 0,80 L -10,200 L 15,200 L 25,80 Z" />
    <!-- Left shoe -->
    <path class="shoes" d="M -75,200 Q -75,195 -65,195 L -40,195 Q -30,195 -30,200 L -30,210 L -75,210 Z" />
    <!-- Right shoe -->
    <path class="shoes" d="M -20,200 Q -20,195 -10,195 L 15,195 Q 25,195 25,200 L 25,210 L -20,210 Z" />
  </g>

  <!-- SUIT BODY -->
  <g id="body">
    <!-- Shirt (visible at collar area) -->
    <polygon class="shirt" points="-30,-15 30,-15 28,30 -28,30" />
    <!-- Suit jacket body -->
    <path class="suit" d="M -55,15 L -55,80 Q -55,90 -40,95 L 35,95 Q 50,90 50,80 L 50,15 Z" />
    <!-- Left lapel -->
    <path class="lapel" d="M -5,-5 L -30,10 L -50,15 L -30,0 Z" />
    <!-- Right lapel -->
    <path class="lapel" d="M 5,-5 L 30,10 L 50,15 L 30,0 Z" />
    <!-- Left jacket flap (below lapel) -->
    <path class="suit" d="M -30,0 L -50,15 L -50,80 Q -50,85 -40,90 Q -20,85 -10,80 Z" />
    <!-- Right jacket flap -->
    <path class="suit" d="M 30,0 L 50,15 L 50,80 Q 50,85 40,90 Q 20,85 10,80 Z" />
    <!-- Jacket center opening -->
    <path d="M -5,-5 L -8,15 L -5,30 Q 0,35 5,30 L 8,15 Z" fill="#1a1a1a" opacity="0.3" />
    <!-- Tie -->
    <path class="tie" d="M -5,-5 L -5,55 Q -5,65 0,68 Q 5,65 5,55 L 5,-5 Z" />
    <!-- Tie knot -->
    <polygon class="tie-knot" points="-10,5 10,5 8,-10 -8,-10" />
    <!-- Belt -->
    <rect class="belt" x="-50" y="75" width="95" height="6" rx="2" />
    <!-- Gold buttons -->
    <circle class="button" cx="0" cy="30" r="4" />
    <circle class="button" cx="0" cy="50" r="4" />
    <!-- Pocket square -->
    <polygon class="pocket-sq" points="-45,20 -35,20 -37,10 -43,12" />
  </g>

  <!-- ARMS (suit sleeves) -->
  <g id="arms">
    <!-- Left arm -->
    <path class="suit" d="M -55,20 L -80,50 Q -85,65 -75,80 L -65,78 Q -70,65 -65,50 L -50,25 Z" />
    <!-- Left paw (hand) -->
    <ellipse class="fur" cx="-70" cy="82" rx="10" ry="7" />
    <!-- Right arm -->
    <path class="suit" d="M 50,20 L 75,50 Q 80,65 70,80 L 60,78 Q 65,65 60,50 L 45,25 Z" />
    <!-- Right paw (hand) -->
    <ellipse class="fur" cx="65" cy="82" rx="10" ry="7" />
  </g>

  <!-- HEAD -->
  <g id="head">
    <!-- Left ear (small, rounded) -->
    <path class="fur" d="M -40,-85 Q -45,-110 -30,-110 Q -20,-105 -20,-90 Z" />
    <path class="ear-inner" d="M -36,-88 Q -38,-103 -30,-103 Q -24,-100 -24,-90 Z" />
    <!-- Right ear (small, rounded) -->
    <path class="fur" d="M 20,-90 Q 20,-105 30,-110 Q 45,-110 40,-85 Z" />
    <path class="ear-inner" d="M 24,-90 Q 24,-100 30,-103 Q 38,-103 36,-88 Z" />
    <!-- Head face (round, flat Persian) -->
    <ellipse class="fur" cx="-5" cy="-45" rx="50" ry="42" />
    <!-- Fur tufts on top -->
    <path class="fur-fluff" d="M -25,-85 Q -15,-95 -5,-87 Q 5,-95 15,-87 Q 20,-90 15,-80 L -25,-80 Z" />
    <!-- Left cheek fluff -->
    <path class="fur-fluff" d="M -50,-35 Q -65,-30 -55,-20 Q -60,-15 -45,-20 Q -55,-5 -40,-15 Z" />
    <!-- Right cheek fluff -->
    <path class="fur-fluff" d="M 40,-20 Q 55,-5 45,-15 Q 60,-15 55,-20 Q 65,-30 50,-35 Z" />
    <!-- Left glasses lens -->
    <circle class="glasses-lens" cx="-22" cy="-50" r="16" />
    <!-- Bridge between lenses -->
    <path class="glasses" d="M -6,-50 Q -5,-47 -4,-50" />
    <!-- Right glasses lens -->
    <circle class="glasses-lens" cx="18" cy="-50" r="16" />
    <!-- Left eye -->
    <g id="left-eye">
      <circle class="eye-white" cx="-22" cy="-48" r="10" />
      <ellipse class="iris" cx="-22" cy="-48" rx="7" ry="9" />
      <circle class="pupil" cx="-22" cy="-48" r="6" />
      <circle class="catchlight" cx="-20" cy="-51" r="2.5" />
    </g>
    <!-- Right eye -->
    <g id="right-eye">
      <circle class="eye-white" cx="18" cy="-48" r="10" />
      <ellipse class="iris" cx="18" cy="-48" rx="7" ry="9" />
      <circle class="pupil" cx="18" cy="-48" r="6" />
      <circle class="catchlight" cx="20" cy="-51" r="2.5" />
    </g>
    <!-- Nose (small, pink, Persian flat nose) -->
    <ellipse class="nose" cx="-2" cy="-32" rx="5" ry="3.5" />
    <!-- Mouth marker (invisible; position extracted at runtime) -->
    <circle id="mouth-marker" cx="-2" cy="-24" r="0.01" fill="none" stroke="none" />
    <!-- Whiskers -->
    <g id="whiskers">
      <line class="whisker" x1="-35" y1="-32" x2="-65" y2="-38" />
      <line class="whisker" x1="-35" y1="-28" x2="-65" y2="-28" />
      <line class="whisker" x1="-35" y1="-24" x2="-62" y2="-18" />
      <line class="whisker" x1="31" y1="-32" x2="60" y2="-38" />
      <line class="whisker" x1="31" y1="-28" x2="60" y2="-28" />
      <line class="whisker" x1="31" y1="-24" x2="58" y2="-18" />
    </g>
  </g>
</svg>'''
# NOTE: no mouth in cat.svg — mouth is created dynamically in animator.py via Manim primitives


if __name__ == "__main__":
    assets = Path(__file__).parent / "assets"
    assets.mkdir(exist_ok=True)
    (assets / "cat.svg").write_text(CAT_SVG, encoding="utf-8")
    print("cat.svg created in assets/")
