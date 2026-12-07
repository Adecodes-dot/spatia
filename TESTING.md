# Testing Spatia on a real room

Open on your phone: **https://spatia.pegbasket.workers.dev**

Spatia has never been checked against a real photo, so the most valuable thing
you can do is **Test 1**: measure a wall with the app and with a tape, and
compare the two numbers. Everything else matters less.

## What you need

- A phone with its normal camera.
- A tape measure, or a laser measure if you have one.
- An A4 sheet and some tape.
- 30–45 minutes, and two rooms if you can: one **empty** (or nearly empty) and
  one **furnished**.

## Taking the photo: the rules

These rules matter more than anything else in this guide. Each one protects
something the measuring maths depends on.

| Do | Don't | Why |
|---|---|---|
| Use the **1x** lens | Use 0.5x (ultra-wide) or zoom | Ultra-wide lenses bend straight lines, so the corners land in the wrong place. |
| Pick the photo **straight from your camera roll** inside the app | Send it through WhatsApp, Telegram or email, screenshot it, or edit it first | Those strip the camera data the app reads, and cropping moves the centre of the picture, which skews the result. |
| Stand **off to one side**, about 20–45° from square-on | Stand straight in front of the wall | An angled shot lets the app work out the wall's proportions by itself. A square-on shot makes it ask you for a second known length. |
| Get the **whole wall in frame**, including the line where wall meets ceiling | Cut off corners | You need to tap the corners. |
| Use good light, hold the phone still, and keep the photo sharp | Use night mode blur or portrait mode | You can't tap a corner precisely if you can't see it. |
| Put something of known size **flat on the same wall** | Rely on an object standing in front of the wall | Everything measured must lie on the wall's surface. |

**iPhone:** go to Settings › Camera › Formats and choose **Most Compatible**.
That saves photos as JPEG, and JPEG is where the app reads the camera data.

**The known-size object:** a door you measure yourself with the tape is better
than an A4 sheet. A longer reference means less error from finger taps.
The A4 sheet is the fallback when there is no door on that wall. The built-in
door sizes are standard heights; your door may not be one, so measure it.

## Empty room vs furnished room

The app handles both with the **same measuring tool**. What changes is which
rectangle you tap.

**Empty room.** Tap the wall's own 4 corners: the two floor corners and the two
ceiling corners. Read off the width and height.

**Furnished room.** Sofas, beds and wardrobes usually hide the floor corners.
Don't guess where a hidden corner is. Instead:

1. For Step 1, tap the corners of a rectangle you **can** fully see on that
   wall: a door frame, a window, a framed picture, or your taped-up A4 sheet.
2. For Step 2, tap both ends of your known length.
3. For Step 3, measure the wall's length **along the ceiling line**, from one
   top corner to the other. The ceiling line sits on the wall's surface and
   furniture almost never covers it.

What a furnished room **cannot** do:

- **Measure the furniture from the photo.** A sofa's front edge is not on the
  wall's surface, so any number for it would be wrong. Measure furniture with
  the tape.
- **Measure a wall that is completely covered**, for example by full-height
  wardrobes or shelving. Measure that wall with the tape and type the size in.
- **Capture your existing furniture.** The app measures the room, not what's in
  it. To show existing pieces, add matching items from the catalog in step 2,
  Design.

## The tests

Fill in the scorecard at the end as you go.

### Test 1: accuracy (the important one)

1. Measure one wall's length and the ceiling height with the tape. Write them
   down.
2. Tape an A4 sheet to that wall, or measure a door on it.
3. Take an angled 1x photo following the rules above.
4. In the app go to **1 Measure**, choose the photo, then:
   - Tap the 4 corners (wall corners if empty, door or window if furnished).
   - Tap both ends of the known length, pick or type its size, and press
     **Set scale**.
   - Tap the two ends of the wall length (along the ceiling line).
5. Note what the app says under "Proportions worked out from…".
6. Compare the app's numbers with your tape's numbers.

**Pass:** within 2%, which is about 6 cm on a 3 m wall. **Usable:** within 5%.
**Fail:** more than 5% off.

### Test 2: square-on shot

Photograph the **same wall** from straight in front. The app should say the
photo is too square-on and ask for a **second known length running the other
way**. That is correct behaviour, not a bug. Give it one across (A4 short edge,
door width) and one up-and-down (A4 long edge, door height), then compare with
the tape.

**Fail:** the app gives you a number without asking for the second length.

### Test 3: furnished room

Repeat Test 1 in a furnished room, using the door/window/A4 rectangle and the
ceiling line as described above.

### Test 4: forwarded photo

Send the Test 1 photo to yourself on WhatsApp and measure the forwarded copy.
WhatsApp strips the camera data. Either of these is correct:

- an angled photo still works, with the note "perspective in the photo"; or
- the app asks for a second length.

**Fail:** a number more than 5% off with no warning.

### Test 5: video

Record a slow pan across the wall, choose the video, pause on a sharp frame, and
press **Measure this frame**. Video frames carry no camera data, so expect it to
ask for two known lengths unless the frame is clearly angled.

### Test 6: the rest of the app (quick pass)

- [ ] **Measure:** set the room to your tape numbers. Add the door and one
  window. The plan should look like your room.
- [ ] **Design:** add a bed or sofa, drag it in 2D, then switch to 3D and orbit
  around. Push a piece through a wall and check it gets flagged.
- [ ] **Budget:** type a real price for one item and check that the "est."
  label goes away. Export CSV. Open the print pack.
- [ ] **Install:** use *Add to Home Screen*, open it from the icon, turn on
  airplane mode and check it still opens.

## Scorecard

Send this back, plus the **original photos** for any failed or "usable" rows.
The app doesn't keep photos.

Phone model: ________

| Test | Room | Tape | App | % off | "Worked out from…" | Notes |
|---|---|---|---|---|---|---|
| 1 wall length | empty / furnished | | | | | |
| 1 ceiling height | | | | | | |
| 2 square-on | | | | | | |
| 3 furnished | | | | | | |
| 4 forwarded | | | | | | |
| 5 video | | | | | | |

% off = (app − tape) ÷ tape × 100.

## Known limits (not bugs)

- There is no zoom loupe for tapping. Accuracy depends on how precisely you tap,
  so bigger rectangles and longer known lengths help.
- Rooms are designed one at a time and aren't joined into a whole house.
- Furniture is drawn as simple blocks at the true size, not the real product
  model.
- Projects live in this phone's browser only. Clearing site data deletes them.
- There is no live AR measuring through the camera yet.
