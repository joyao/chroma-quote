-- Populate studio product photos for seeded printed storage items (only if image_url is currently empty)
UPDATE printed_items SET image_url = './images/stock/fluted-planter.jpg'
WHERE id = 'stock-fluted-planter' AND (image_url IS NULL OR image_url = '');

UPDATE printed_items SET image_url = './images/stock/headphone-mount.jpg'
WHERE id = 'stock-headphone-hook' AND (image_url IS NULL OR image_url = '');

UPDATE printed_items SET image_url = './images/stock/gridfinity-tray.jpg'
WHERE id = 'stock-gridfinity-tray' AND (image_url IS NULL OR image_url = '');

UPDATE printed_items SET image_url = './images/stock/keycap-fidget.jpg'
WHERE id = 'stock-ams-fidget-cube' AND (image_url IS NULL OR image_url = '');
