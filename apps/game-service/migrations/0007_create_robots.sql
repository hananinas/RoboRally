-- migrate:up
CREATE TABLE robots (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sprite TEXT NOT NULL,
  preview_size INTEGER NOT NULL,
  retired_at INTEGER
) STRICT;

INSERT INTO robots (id, name, sprite, preview_size) VALUES
  ('tank', 'Tank', '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">
  <symbol id="testTank1" viewBox="0 0 57 87">
    <rect x="5.5901" y="27.0000" width="14.1890" height="53.0000" rx="2.5000" fill="#313131" />
    <rect x="37.2209" y="27.0000" width="14.1890" height="53.0000" rx="2.5000" fill="#313131" />
  </symbol>
  <symbol id="testTank2" viewBox="0 0 57 87">
    <rect x="5.5901" y="24.0000" width="14.1890" height="60.0000" rx="3.0000" fill="#313131" />
    <rect x="37.2209" y="24.0000" width="14.1890" height="60.0000" rx="3.0000" fill="#313131" />
    <rect x="6.9000" y="33.0000" width="9.2000" height="42.0000" rx="2.0000" fill="#6e7986" />
    <rect x="40.3000" y="33.0000" width="9.2000" height="42.0000" rx="2.0000" fill="#6e7986" />
    <rect x="16.3206" y="35.8206" width="24.3589" height="39.3589" rx="2.1794" fill="color-mix(in srgb, var(--tank-colour, #c74f4f) 86%, #313131)" />
  </symbol>
  <symbol id="testTank3" viewBox="0 0 57 87">
    <rect x="5.5901" y="25.0000" width="14.1890" height="8.0000" rx="2.8000" fill="#313131" />
    <rect x="5.5901" y="75.0000" width="14.1890" height="8.0000" rx="2.8000" fill="#313131" />
    <rect x="37.2209" y="25.0000" width="14.1890" height="8.0000" rx="2.8000" fill="#313131" />
    <rect x="37.2209" y="75.0000" width="14.1890" height="8.0000" rx="2.8000" fill="#313131" />
    <rect x="6.9000" y="33.0000" width="9.2000" height="42.0000" rx="2.0000" fill="#b0b4b8" />
    <rect x="40.3000" y="33.0000" width="9.2000" height="42.0000" rx="2.0000" fill="#b0b4b8" />
  </symbol>
  <symbol id="testTank4" viewBox="0 0 57 87">
    <rect x="5.5901" y="27.0000" width="14.1890" height="53.0000" rx="2.5000" fill="#313131" />
    <rect x="37.2209" y="27.0000" width="14.1890" height="53.0000" rx="2.5000" fill="#313131" />
    <rect x="13.6010" y="33.1010" width="29.7980" height="44.7980" rx="4.8990" fill="color-mix(in srgb, var(--tank-colour, #c74f4f) 86%, #313131)" />
  </symbol>
  <symbol id="testTank5" viewBox="0 0 57 87">
    <rect x="15.5000" y="35.0000" width="26.0000" height="41.0000" rx="3.0000" fill="var(--tank-colour, #c74f4f)" />
  </symbol>
  <symbol id="testTank6" viewBox="0 0 57 87">
    <rect x="24.6270" y="6.0000" width="7.7460" height="43.0000" rx="1.5000" fill="color-mix(in srgb, var(--tank-colour, #c74f4f) 86%, #313131)" />
    <rect x="17.2919" y="42.2919" width="22.4162" height="27.4162" rx="3.7081" fill="color-mix(in srgb, var(--tank-colour, #c74f4f) 86%, #313131)" />
  </symbol>
  <symbol id="testTank7" viewBox="0 0 57 87">
    <rect x="25.3775" y="6.0000" width="6.2450" height="43.0000" rx="1.5000" fill="var(--tank-colour, #c74f4f)" />
    <rect x="17.0000" y="42.0000" width="23.0000" height="28.0000" rx="4.0000" fill="color-mix(in srgb, var(--tank-colour, #c74f4f) 86%, #313131)" />
  </symbol>
  <symbol id="testTank8" viewBox="0 0 57 87">
    <rect x="19.0635" y="44.0635" width="18.8730" height="23.8730" rx="1.9365" fill="var(--tank-colour, #c74f4f)" />
  </symbol>
</svg>', 175),
  ('fork-clamp', 'Fork Clamp', '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">
  <symbol id="fork-clamp1" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-25" y="3" width="10" height="25" rx="2" fill="#313131" />
      <rect x="15" y="3" width="10" height="25" rx="2" fill="#313131" />
      <rect x="-14" y="2" width="28" height="25" rx="4" fill="#313131" />
    </g>
  </symbol>
  <symbol id="fork-clamp2" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-25" y="1" width="10" height="29" rx="2.5" fill="#313131" />
      <rect x="15" y="1" width="10" height="29" rx="2.5" fill="#313131" />
      <rect x="-24" y="7" width="6" height="18" rx="1.5" fill="#6e7986" />
      <rect x="18" y="7" width="6" height="18" rx="1.5" fill="#6e7986" />
      <path d="M-15 15 C-31 10 -32 -12 -21 -26 L-10 -33 Q-8 -34 -8 -31 L-9 -26 C-18 -18 -21 -7 -12 3 Z" fill="#313131" />
      <g transform="scale(-1 1)">
        <path d="M-15 15 C-31 10 -32 -12 -21 -26 L-10 -33 Q-8 -34 -8 -31 L-9 -26 C-18 -18 -21 -7 -12 3 Z" fill="#313131" />
      </g>
      <rect x="-14" y="0" width="28" height="27" rx="4" fill="color-mix(in srgb, var(--robot-colour, var(--tank-colour, #c74f4f)) 86%, #313131)" />
    </g>
  </symbol>
  <symbol id="fork-clamp3" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-25" y="2" width="10" height="5" rx="2" fill="#313131" />
      <rect x="-25" y="25" width="10" height="4" rx="2" fill="#313131" />
      <rect x="15" y="2" width="10" height="5" rx="2" fill="#313131" />
      <rect x="15" y="25" width="10" height="4" rx="2" fill="#313131" />
      <rect x="-24" y="7" width="6" height="18" rx="1.5" fill="#b0b4b8" />
      <rect x="18" y="7" width="6" height="18" rx="1.5" fill="#b0b4b8" />
      <path d="M-15 15 C-31 10 -32 -12 -21 -26 L-10 -33 Q-8 -34 -8 -31 L-9 -26 C-18 -18 -21 -7 -12 3 Z" fill="#313131" />
      <g transform="scale(-1 1)">
        <path d="M-15 15 C-31 10 -32 -12 -21 -26 L-10 -33 Q-8 -34 -8 -31 L-9 -26 C-18 -18 -21 -7 -12 3 Z" fill="#313131" />
      </g>
      <rect x="-14" y="0" width="28" height="27" rx="4" fill="color-mix(in srgb, var(--robot-colour, var(--tank-colour, #c74f4f)) 86%, #313131)" />
    </g>
  </symbol>
  <symbol id="fork-clamp4" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-25" y="3" width="10" height="25" rx="2" fill="#313131" />
      <rect x="15" y="3" width="10" height="25" rx="2" fill="#313131" />
      <path d="M-15 15 C-31 10 -32 -12 -21 -26 L-10 -33 Q-8 -34 -8 -31 L-9 -26 C-18 -18 -21 -7 -12 3 Z" fill="#6e7986" />
      <g transform="scale(-1 1)">
        <path d="M-15 15 C-31 10 -32 -12 -21 -26 L-10 -33 Q-8 -34 -8 -31 L-9 -26 C-18 -18 -21 -7 -12 3 Z" fill="#6e7986" />
      </g>
      <rect x="-14" y="0" width="28" height="27" rx="4" fill="var(--robot-colour, var(--tank-colour, #c74f4f))" />
    </g>
  </symbol>
  <symbol id="fork-clamp5" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <path d="M-15 12 C-28 8 -29 -11 -19 -24 L-11 -30 L-11 -26 C-20 -18 -23 -6 -13 3 Z" fill="#b0b4b8" />
      <g transform="scale(-1 1)">
        <path d="M-15 12 C-28 8 -29 -11 -19 -24 L-11 -30 L-11 -26 C-20 -18 -23 -6 -13 3 Z" fill="#b0b4b8" />
      </g>
      <rect x="-13" y="1" width="26" height="25" rx="4" fill="color-mix(in srgb, var(--robot-colour, var(--tank-colour, #c74f4f)) 86%, #313131)" />
    </g>
  </symbol>
  <symbol id="fork-clamp6" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-13" y="1" width="26" height="25" rx="4" fill="color-mix(in srgb, var(--robot-colour, var(--tank-colour, #c74f4f)) 86%, #313131)" />
    </g>
  </symbol>
  <symbol id="fork-clamp7" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-12" y="2" width="24" height="23" rx="4" fill="var(--robot-colour, var(--tank-colour, #c74f4f))" />
    </g>
  </symbol>
  <symbol id="fork-clamp8" viewBox="0 0 84 84">
    <g transform="translate(42 42)">
      <rect x="-11" y="3" width="22" height="21" rx="4" fill="var(--robot-colour, var(--tank-colour, #c74f4f))" />
    </g>
  </symbol>
</svg>', 150);

-- migrate:down
DROP TABLE robots;
