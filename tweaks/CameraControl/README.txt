Camera Control Flash 0.1.0 (experimental)

What it attempts:
- Hook SpringBoard's physical-button event handler.
- When the configured event type is received as a press, toggle the flashlight.
- Show a centered black rounded HUD with a flashlight SF Symbol while the torch is on.

Important:
The Camera Control button's private event type and flashlight-controller selectors are not a stable/public API. The default event type 105 is a probe value, not a verified value for every iOS build. If the button does nothing, use the event-type diagnostic build or inspect SpringBoard logs to identify the event value, then set Camera button event type accordingly. Do not assume this has been validated on iOS 27 without device testing.

Install as a normal JavaScript tweak package in the user's tweak loader. Respring after installation. Remove/disable the tweak if SpringBoard becomes unstable.
