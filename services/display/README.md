# Glassick — Pi display power agent

Cuts the 4K panel's HDMI power when the room is empty and restores it when
someone returns, driven by camera presence (the frame's `awake` flag). The
browser already dims to black on its own; this agent adds **real** power-off.

Runs on the **Pi 5** (the display), alongside the kiosk.

## Quick run

```bash
pip3 install requests   # only dependency
GLASSICK_SERVER_URL=http://localhost:8080 python3 dpms_agent.py
```

Defaults use `vcgencmd display_power 0/1`. For a Wayland (labwc) setup:

```bash
GLASSICK_DISPLAY_OFF_CMD='wlr-randr --output HDMI-A-1 --off' \
GLASSICK_DISPLAY_ON_CMD='wlr-randr --output HDMI-A-1 --on' \
python3 dpms_agent.py
```

## Run at boot (systemd, user service)

Edit `glassick-dpms.service` to match the bundle path on the Pi, then:

```bash
mkdir -p ~/.config/systemd/user
cp glassick-dpms.service ~/.config/systemd/user/
systemctl --user enable --now glassick-dpms
loginctl enable-linger "$USER"   # so it runs without an active login
```

## Notes
- The agent fails **safe**: if it can't reach the server it keeps the screen on.
- Presence/`awake` comes from the camera greeter on the mini (`services/voice`),
  so this agent needs that running to do anything.
- Pure power-off via DPMS is invisible to Chromium, so the slideshow resumes
  instantly when the panel comes back.
