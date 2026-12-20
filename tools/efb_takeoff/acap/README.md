How `../acap_max9.json` was made from Boeing's public airport planning document D6-38A004 Rev K (July 2025),
pages 3-29 to 3-32 (737-9 LEAP-1B28, standard day and +15/+25/+35 °C, dry runway, zero wind, A/C off).

Run in a folder holding the chart pictures `i77.png`..`i80.png` taken out of the PDF (PyMuPDF `extract_image`):
`fit.py` per chart (trace from each curve's end point + row/column reading, robust fit), then `guided.py`
(three curves of the +15 °C chart follow hand-read guide points), then `build_table.py`.
Every chart was checked by drawing the table back over the picture.
