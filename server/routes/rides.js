import express from 'express';
import {
  listRides,
  listMyPublishedRides,
  suggestLocations,
  searchRides,
  createRide,
} from '../controllers/ridesController.js';
import { createJoinRequest } from '../controllers/requestsController.js';

const router = express.Router();

// GET /api/rides - list all published rides
router.get('/', listRides);

// GET /api/rides/mine - list signed-in driver's rides + incoming requests
router.get('/mine', listMyPublishedRides);

// GET /api/rides/places - Photon place autocomplete suggestions
router.get('/places', suggestLocations);

// GET /api/rides/search - PostGIS route-matching search (pickup -> drop)
router.get('/search', searchRides);

// POST /api/rides - publish a new car or bike ride (requires Clerk auth)
router.post('/', createRide);

// POST /api/rides/:id/requests - rider sends a join request
router.post('/:id/requests', createJoinRequest);

export default router;
