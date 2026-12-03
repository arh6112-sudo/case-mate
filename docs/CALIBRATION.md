# Calibration workflow

Software cannot prove that a case fits. Calibration coupons are a cheap way to measure fit on **your** printer, filament and phone before printing the whole case.

1. **Studio → Engineering mode → Calibrate.** Choose a region:
   - *Corner fit*: corner radius, sidewall, back and lip at one corner.
   - *Buttons / removal relief*: the side with the most buttons, including covers/slots and the removal relief.
   - *Charging port*: port, speaker and microphone alignment.
   - *Camera opening*: opening shape, clearance and surround height.
   - *Retaining lip (top edge)*: lip retention across the full width and Z clearance.
2. Choose the first offset, step and number of variants (2–6). Offsets are **per side** and are added to the current Precision Fit X/Y/Z clearances.
3. The viewport shows the coupons. They are cut from the real case geometry, with decorative layers, patterns and textures left out. Variant *n* has *n* engraved dots on its back.
4. Export **3MF** (one named object per variant) or STL. Print with the same printer, nozzle, filament and orientation you will use for the case (back on the plate).
5. Test each coupon on the phone and note installation, removal, retention, alignment and any cracking.
6. **Record test result** in the panel. Records are stored per phone + material (+ printer/nozzle) in this browser.
7. **Apply offset to case** transfers the best offset into Precision Fit.

A record documents one configuration only. It does not change the phone profile's verification level, and a good coupon is evidence for that region, not proof that the complete case fits. Print and test the full case as well (see [PHYSICAL-VALIDATION.md](PHYSICAL-VALIDATION.md)).
