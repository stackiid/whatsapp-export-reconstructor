/** Scalable drop target artwork. The sheets lift when a file is dragged in. */
export default function ArchiveArt() {
  const ink = "#123b32";
  return (
    <svg
      className="archive-art"
      viewBox="0 0 560 500"
      role="img" aria-label="A ZIP folder holding a chat, photo and voice message"
      focusable="false"
      fill="none"
      stroke={ink}
      strokeWidth="3.4"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path
        fill="#bbebbb"
        stroke="none"
        d="M81 244C80 142 163 58 265 58c99 0 200 68 221 170 23 113-73 206-191 208-119 2-213-85-214-192Z"
      />
      <ellipse fill="#9fd7a4" stroke="none" cx="284" cy="443" rx="177" ry="13" />
      <path
        strokeWidth="2.2"
        strokeDasharray="6 9"
        d="M79 324C8 267 25 172 94 174c53 1 41 59 12 43-32-18 6-99 66-109M482 352c66-30 63-96 15-104-29-5-31 28-11 25 22-4 32-45 9-75"
      />
      <g fill={ink} strokeWidth="2.5">
        <path d="M105 306q-47-56-60-30-9 22 60 30Z" />
        <path d="M130 367q-63-48-65-17-1 20 65 17Z" />
        <path d="M445 374q66-41 66-10 0 16-66 10Z" />
        <path d="M449 336q22-58 41-39 12 15-41 39Z" />
      </g>
      <path strokeWidth="3" d="M59 290q64 26 103 118m337-47q-46 6-97 70" />
      <path
        d="M118 346c-42-86-19-91-7-79q14 13 7 79Zm-10-16q-76-36-79-8-2 23 79 8Zm317 60c30-78 61-51 51-39q-9 13-51 39Z"
        fill="#40ba77"
      />
      <g transform="rotate(-6 267 315)">
        <path d="M118 217q0-18 18-18h91q11 0 18 9l23 27h144q15 0 15 18v164H140q-20 0-20-20Z" fill="#edaa3c" />
        <path d="M110 213q0-18 18-18h91q11 0 18 9l23 27h144q15 0 15 18v163H140q-16 0-17-19Z" fill="#ffcb57" />
        <path strokeWidth="2.5" d="M126 210h91l12 14" />
      </g>
      <g className="art-paper">
        <g transform="rotate(9 318 241)">
          <path d="M212 112q0-18 18-18h126l56 54v219H212Z" fill="#81cba2" />
          <path d="M205 106q0-18 18-18h126l56 54v219H205Z" fill="#fffef9" />
          <path fill="#dcf8cf" d="M349 88v38q0 16 16 16h40Z" />
          <path d="M231 126h81m-81 16h54" strokeWidth="6" />
          <path d="M232 171h142m-142 17h114m-114 17h132m-132 17h70" stroke="#91ac9d" strokeWidth="5" />
        </g>
        <g transform="rotate(-14 155 243)">
          <rect x="92" y="164" width="144" height="163" rx="12" fill={ink} />
          <rect x="87" y="158" width="144" height="163" rx="12" fill="#fffef9" />
          <rect x="99" y="171" width="120" height="111" rx="6" fill="#acdef5" strokeWidth="2.6" />
          <circle cx="182" cy="199" r="15" fill="#ffca54" strokeWidth="2.6" />
          <path fill="#72d78d" d="M99 237q13-16 31-16c25 0 56 42 89 41v13q0 7-6 7H105q-6 0-6-7Z" strokeWidth="2.6" />
          <path fill="#078568" d="M122 282c24-9 66-66 97-55v48q0 7-6 7Z" strokeWidth="2.6" />
          <path d="M116 193h22m-8-8h22" strokeWidth="5" stroke="#fff" />
        </g>
        <g transform="rotate(-7 174 108)">
          <path fill={ink} d="M133 64h79a37 37 0 0 1 0 74h-46l-30 20 2-20h-5a37 37 0 0 1 0-74Z" />
          <path fill="#32da78" d="M130 57h79a37 37 0 0 1 0 74h-46l-30 20 2-20h-5a37 37 0 0 1 0-74Z" />
          {[144, 169, 194].map((x) => (
            <circle key={x} cx={x} cy="94" r="6.5" fill={ink} stroke="none" />
          ))}
        </g>
        <g transform="rotate(6 413 215)">
          <path d="M345 186h126a32 32 0 0 1 0 64h-4l2 16-25-16h-99a32 32 0 0 1 0-64Z" fill={ink} />
          <path d="M342 180h126a32 32 0 0 1 0 64h-4l2 16-25-16h-99a32 32 0 0 1 0-64Z" fill="#fffef9" />
          <circle cx="344" cy="212" r="20" strokeWidth="2.5" fill="#25d366" />
          <path d="m340 204 12 8-12 8Z" fill={ink} strokeWidth="2" />
          {[5, 12, 20, 10, 26, 34, 18, 10, 24, 12, 21, 32, 20, 11, 5].map((h, i) => (
            <path key={i} d={`M${378 + i * 7} ${212 - h / 2}v${h}`} strokeWidth="4" />
          ))}
        </g>
      </g>
      <g transform="rotate(-4 283 363)">
        <path
          d="M132 290q-5-17 13-17h101q9 0 15 8l14 17h164q19 0 15 19l-23 106q-3 16-22 16H158q-15 0-17-18Z"
          fill={ink}
        />
        <path
          d="M125 286q-5-17 13-17h101q9 0 15 8l14 17h164q19 0 15 19l-23 106q-3 16-22 16H151q-15 0-17-18Z"
          fill="#ffd36d"
        />
        <path d="M143 282h93l13 16" stroke="#fff3bc" strokeWidth="5" />
        <path d="M142 411q1 15 13 15h246q12 0 14-13l20-101" stroke="#f8b23c" strokeWidth="8" />
      </g>
      <g transform="rotate(-4 283 363)">
        <rect x="228" y="328" width="108" height="60" rx="12" fill="#ffedbc" strokeWidth="2.8" />
        <path d="M245 345h20l-20 26h20m10-26h17m-8.5 0v26m-8.5 0h17m10 0v-26h11q9 0 9 8t-9 8h-11" strokeWidth="4.8" />
      </g>
      <g transform="translate(413 364) rotate(12)">
        <circle cx="3" cy="4" r="42" fill={ink} />
        <circle r="42" fill="#fefdf9" />
        <path d="M0 21C-10 13-31-1-21-14q10-12 21 1 11-13 21-1C31-1 10 13 0 21Z" fill="#ff836d" strokeWidth="3" />
      </g>
      <g fill="#ffdd72" strokeWidth="2.8">
        <path d="M461 57q2 23 22 26-20 2-22 25-3-23-23-25 20-3 23-26Z" />
        <path d="M63 92q2 13 14 16-12 2-14 16-2-14-14-16 12-3 14-16Z" />
        <path d="M86 390q2 17 17 19-15 2-17 19-3-17-17-19 14-2 17-19Z" />
      </g>
      <path d="m265 42-4-18m21 22 11-18m1 31 18-7m164 96 14-13m-6 27 20-2m-397 7-16-10" strokeWidth="4" />
    </svg>
  );
}
