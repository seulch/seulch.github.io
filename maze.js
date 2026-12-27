customElements.define("ray-demo", class extends HTMLElement {
  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    const controls = [
      ["Left", "Turn left", "M8 4 3 9l5 5M3 9h8a6 6 0 0 1 6 6v2"],
      ["Move", "Move forward", "M4 9l6-6 6 6M10 3v14"],
      ["Right", "Turn right", "M12 4l5 5-5 5m5-5H9a6 6 0 0 0-6 6v2"],
      ["Reset", "Reset position", "M3 3v5h5M3 8a7 7 0 1 1 1 6"]
    ];
    root.innerHTML = `
      <style>
        :host { display:block; font-family:inherit; color:#152348 }
        .maze { display:block; width:100%; max-height:236px; background:#eef2ff; border-radius:12px }
        .controls { display:flex; gap:5px; margin-top:10px }
        button { display:flex; flex:1; align-items:center; justify-content:center; gap:4px; padding:0;
          min-height:42px; font:inherit; font-size:clamp(12px, 2.8vw, 14px); font-weight:600;
          border:1px solid #c7ccdb; background:#fffdf8; border-radius:9px; color:inherit;
          cursor:pointer; touch-action:manipulation }
        button:hover { background:#eef2ff }
        button:active { background:#dbe3ff }
        :focus-visible { outline:2px solid #123df0; outline-offset:2px }
        [role=status] { position:absolute; overflow:hidden; width:1px; height:1px; clip-path:inset(50%) }
      </style>
      <svg class="maze" viewBox="-.25 -.25 12.5 5.5" tabindex="0" role="img"
           aria-label="Ray-casting maze. Use the arrow keys to move and turn.">
        <path id="rays" fill="none" stroke="#123df0" stroke-width=".038" opacity=".68"/>
        <path id="walls" fill="none" stroke="#152348" stroke-width=".16" stroke-linecap="round"/>
        <g id="agent" fill="#123df0">
          <circle r=".31" stroke="white" stroke-width=".06"/>
          <path fill="white" d="M.21 0 -.13 -.16 -.065 0 -.13 .16Z"/>
        </g>
      </svg>
      <div class="controls">${controls.map(([label, action, path]) => `
        <button type="button" aria-label="${action}" data-action="${label}">
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor"
               stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="${path}"/>
          </svg>${label}
        </button>`).join("")}
      </div>
      <span role="status"></span>`;

    // Each segment runs from left to right or top to bottom along cell edges.
    const walls = [
      [0,0,12,0], [12,0,12,5], [0,5,12,5], [0,0,0,5],
      [2,0,2,2], [1,2,2,2], [0,3,3,3], [2,4,4,4], [4,3,4,4],
      [4,0,4,1], [4,1,6,1], [7,1,7,2], [7,1,8,1], [8,0,8,1],
      [5,3,7,3], [6,3,6,4], [8,2,8,4], [8,2,10,2], [10,1,10,2],
      [9,3,11,3], [10,3,10,5], [11,1,11,2]
    ];
    root.getElementById("walls").setAttribute("d", walls.map(([a,b,c,d]) => `M${a} ${b}L${c} ${d}`).join(""));

    let x, y, direction;
    function distance(dx, dy) {
      let nearest = Infinity;
      for (const [a,b,c,d] of walls) {
        const vertical = a === c;
        const t = vertical ? (a - x) / dx : (b - y) / dy;
        if (t <= 0 || t >= nearest) continue;
        const cross = vertical ? y + t * dy : x + t * dx;
        if (vertical ? cross >= b && cross <= d : cross >= a && cross <= c) nearest = t;
      }
      return nearest;
    }

    function act(action) {
      if (action === "Reset") [x, y, direction] = [3.5, 2.5, 0];
      if (action === "Left") direction = (direction + 3) % 4;
      if (action === "Right") direction = (direction + 1) % 4;
      const [dx, dy] = [[1,0], [0,1], [-1,0], [0,-1]][direction];
      let message = "";
      if (action === "Move" || action === "Back") {
        const step = action === "Move" ? 1 : -1;
        if (distance(step * dx, step * dy) > 1) {
          x += step * dx;
          y += step * dy;
        } else message = "Wall in the way. ";
      }
      const rays = [];
      for (let i = -13; i <= 13; i++) {
        const angle = direction * Math.PI / 2 + i * Math.PI / 39;
        const u = Math.cos(angle), v = Math.sin(angle);
        const length = distance(u, v);
        rays.push(`M${x} ${y}l${u * length} ${v * length}`);
      }
      root.getElementById("rays").setAttribute("d", rays.join(""));
      root.getElementById("agent").setAttribute("transform", `translate(${x} ${y}) rotate(${direction * 90})`);
      const facing = ["east", "south", "west", "north"][direction];
      root.querySelector("[role=status]").textContent = message +
        `Column ${x + .5}, row ${y + .5}, facing ${facing}. ${distance(dx, dy)} cells to wall.`;
    }

    root.querySelectorAll("button").forEach(button =>
      button.addEventListener("click", () => act(button.dataset.action)));
    root.addEventListener("keydown", event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const action = { ArrowLeft:"Left", ArrowRight:"Right", ArrowUp:"Move", ArrowDown:"Back" }[event.key];
      if (action) {
        event.preventDefault();
        act(action);
      }
    });
    act("Reset");
  }
});
