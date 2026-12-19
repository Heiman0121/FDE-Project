export default function Artwork({ design }: { design: boolean }) {
  return (
    <svg
      className="art"
      aria-hidden
      viewBox="0 0 500 210"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient
          id={design ? "sky2" : "sky"}
          x1="0"
          y1="0"
          x2="1"
          y2="1"
        >
          <stop stopColor={design ? "#b5e2da" : "#9ebeff"} />
          <stop offset="1" stopColor={design ? "#eef6d9" : "#e0e8ff"} />
        </linearGradient>
        <pattern
          id={design ? "grid2" : "grid"}
          width="18"
          height="18"
          patternUnits="userSpaceOnUse"
        >
          <path d="M0 18V0H18" fill="none" stroke="#fff" opacity=".42" />
        </pattern>
      </defs>
      <rect
        width="500"
        height="210"
        fill={design ? "url(#sky2)" : "url(#sky)"}
      />
      <rect
        width="500"
        height="210"
        fill={design ? "url(#grid2)" : "url(#grid)"}
      />
      {design ? (
        <g>
          <circle cx="345" cy="83" r="67" fill="#ffeb9d" />
          <path d="M0 176L228 115 512 179V230H0" fill="#70b8ab" />
          {Array.from({ length: 6 }, (_, i) => (
            <g
              key={i}
              transform={
                "translate(" + (-44 + i * 52) + "," + (i * 12 - 7) + ")"
              }
            >
              <path
                d="M0 230V109A89 89 0 0 1 178 109V230H136V109A47 47 0 0 0 42 109V230"
                fill="#116f66"
              />
              <path
                d="M0 230V109A82 82 0 0 1 164 109V230H136V109A54 54 0 0 0 28 109V230"
                fill="#e4f7db"
              />
            </g>
          ))}
          <path fill="#114c4d" d="M288 210L500 155V210" />
          <circle cx="409" cy="152" r="29" fill="#fc8561" />
        </g>
      ) : (
        <g>
          <circle cx="384" cy="87" r="63" fill="#fff4c5" />
          {Array.from({ length: 10 }, (_, i) => (
            <g
              key={i}
              transform={
                "translate(" +
                (i * 53 - 20) +
                " " +
                (178 - Math.sin(i * 0.44) * 38 - i * 12) +
                ")"
              }
            >
              <path d="M0 0L40 13V220H0" fill="#4165e4" />
              <path d="M40 13L86 0V220H40" fill="#18367f" />
              <path d="M0 0L40 13 86 0 46 -13" fill="#f4f7ff" />
              {Array.from({ length: 4 }, (_, k) => (
                <path
                  key={k}
                  d={"M" + (k * 9 + 5) + " " + (k * 3 + 9) + "v180"}
                  stroke="#8aa9ff"
                  strokeWidth="2"
                />
              ))}
            </g>
          ))}
          <path
            d="M70 208Q117 89 244 108T515 21"
            fill="none"
            stroke="#f7f9ff"
            strokeWidth="3"
          />
          <circle cx="244" cy="108" r="7" fill="#fff" />
        </g>
      )}
    </svg>
  );
}
