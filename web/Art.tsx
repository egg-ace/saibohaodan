// Pixel grid. Keep integer boundaries for crisp details at small sizes.
const pixels = [
  "          kk  kk",
  "         krrkkrk",
  "        krrrrrrrk",
  "        krrrsssskk",
  "       kkkkkkkkkkkk",
  "     kkwyyyyyyyyyook",
  "    kwyyyyyyyyyyyyook",
  "   kwyyyyyyyyyyyyyyok",
  "  kwyykkkkkkkkkkkkkkkk",
  "  kyyykaaccckkaccccaak",
  "  kyyykcabcckkabcccack",
  "  kyyykaaaackkaaaaacak",
  "  kyyyykkkkkrrkkkkkkk",
  "  kyyypppyykoookyppyk",
  "   kyyyyyyyykkkyyyyok",
  " kkkyyywwyyyyyyyyyook",
  "kyykyywwwwwwwwwwyyook",
  "koyyyooooowwwwwwwyyok",
  " kyyoyyyyyoowwwwwwyok",
  " koyooyyyyyowwwwwwyok",
  "  kooyooooyowwwwwyook",
  "   kooyyyyywwwwwyyok",
  "    kkooyyyyyyyyook",
  "      kkkkkkkkkkkk",
  "        krk   krk",
  "       krrrk krrrk",
  "       kkkkk kkkkk",
];
const palette: Record<string, string> = {
  k: "#241831",
  r: "#ff5846",
  s: "#c2334b",
  w: "#fff4b3",
  y: "#ffda4c",
  o: "#f59924",
  p: "#ff8b55",
  a: "#273163",
  b: "#fff",
  c: "#51f1e8",
};
export function Chick() {
  return (
    <svg viewBox="0 0 23 27" shapeRendering="crispEdges" aria-hidden="true">
      {pixels.map((line, y) =>
        [...line].map((p, x) =>
          p === " " ? null : (
            <rect key={x} x={x} y={y} width={1} height={1} fill={palette[p]} />
          ),
        ),
      )}
    </svg>
  );
}
export function Scene() {
  return (
    <div className="scene" aria-hidden>
      <svg
        viewBox="0 0 280 100"
        preserveAspectRatio="xMaxYMax slice"
        shapeRendering="crispEdges"
        className="land"
      >
        <defs>
          <linearGradient id="sky" x2="0" y2="1">
            <stop stopColor="#12162c" />
            <stop offset=".62" stopColor="#433577" />
            <stop offset="1" stopColor="#ce779d" />
          </linearGradient>
          <path
            id="pine"
            d="M0 0h2v5h2v4h2v2H4v3h3v4H5v2h4v4H3v7h-5v-7h-6v-4h4v-2h-2v-4h3v-3h-2V9h3V5h2z"
          />
        </defs>
        <path fill="url(#sky)" d="M0 0H280V100H0z" />
        {Array.from({ length: 76 }, (_, i) => (
          <rect
            key={i}
            x={(i * 93) % 277}
            y={(i * i * 5) % 71}
            width={i % 6 ? 0.6 : 1.3}
            height="0.8"
            fill={i % 3 ? "#b0c4ff" : "#ffdc89"}
          />
        ))}
        <path
          fill="#fff2be"
          d="M236 9h6v2h-4v3h-2v7h3v3h7v-2h3v-2h1v5h-2v2h-3v2h-9v-2h-3v-3h-2v-9h2v-3h3z"
        />
        <path
          fill="#7863af"
          d="M73 58h19v-3h9v-4h16v3h10v3h13v2H73zM202 39h11v-3h7v-3h15v4h7v2h10v2h-50z"
        />
        {[0, 1, 2].map((j) => (
          <g key={j} fill={["#423572", "#2b2956", "#181b3c"][j]}>
            {Array.from({ length: 71 }, (_, i) => (
              <rect
                key={i}
                x={i * 4}
                y={Math.round(
                  69 +
                    10 * j +
                    Math.sin(i * 0.32 + j * 4) * 10 +
                    Math.sin(i * 0.71) * 3,
                )}
                width={4}
                height={50}
              />
            ))}
          </g>
        ))}
        {[75, 91, 101, 110, 122, 135, 217, 231, 245, 253, 265, 276].map(
          (x, i) => (
            <use
              key={i}
              href="#pine"
              fill="#131633"
              transform={
                "translate(" +
                x +
                " " +
                (50 + ((i * 7) % 23)) +
                ") scale(" +
                (1 + (i % 3) * 0.5) +
                ")"
              }
            />
          ),
        )}
        <path
          fill="#121326"
          d="M0 98h79v-4h28v-4h19v-4h11v-4h55v2h28v4h17v5h43v7H0z"
        />
        <path
          fill="#5363ae"
          d="M111 90h14v-4h14v-4h56v2h24v3h-32v-2h-46v3h-13v4h-17z"
        />
        {[
          [126, 29],
          [211, 16],
          [114, 62],
          [245, 57],
          [145, 13],
          [88, 35],
        ].map(([x, y], i) => (
          <path
            key={i}
            transform={"translate(" + x + " " + y + ")"}
            fill={i % 2 ? "#ffd858" : "#92ffff"}
            d="M0 -3h1v2h2v2H1v2H0V1h-2v-2h2z"
          />
        ))}
      </svg>
      <div className="bird">
        <Chick />
      </div>
      <img src="/egg.svg" className="prize" alt="" />
    </div>
  );
}

// Highlights follow the asymmetrical shell, independent of its rendered size.
export function ShellPolish() {
  return (
    <svg
      className="shell-polish"
      viewBox="0 0 320 390"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path d="M49 111Q61 88 76 72" strokeWidth="6" opacity=".42" />
        <path d="M85 62l5-5" strokeWidth="4" opacity=".55" />
        <path d="M239 346q32-22 46-52" strokeWidth="3" opacity=".3" />
      </g>
      <g fill="currentColor">
        <path d="M232 79l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM82 106l1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5 5-1.5z" />
        <circle cx="216" cy="72" r="2.5" />
        <circle cx="72" cy="126" r="1.7" />
        <g opacity=".28">
          <circle cx="35" cy="287" r="5" />
          <circle cx="47" cy="297" r="2.5" />
          <circle cx="35" cy="269" r="2.5" />
          <circle cx="56" cy="308" r="4" />
          <circle cx="288" cy="267" r="3" />
          <circle cx="296" cy="253" r="4.5" />
          <circle cx="286" cy="244" r="1.8" />
        </g>
      </g>
    </svg>
  );
}
