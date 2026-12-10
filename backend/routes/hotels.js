const express = require('express');
const router = express.Router();
const hotelController = require('../controllers/hotelController');

router.get('/', hotelController.getAllHotels);
router.post('/', hotelController.createHotel);
router.get('/:id/photo', hotelController.getHotelPhoto);
router.post('/:id/photo', hotelController.saveHotelPhoto);
router.delete('/:id/photo', hotelController.deleteHotelPhoto);
router.put('/:id', hotelController.updateHotel);
router.delete('/:id', hotelController.deleteHotel);

module.exports = router;
