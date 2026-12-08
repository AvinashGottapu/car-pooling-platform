import express from 'express';
import { listRides, searchRides, createRide } from '../controllers/ridesController.js';

const router = express.Router();

// GET /api/rides - list all published rides
router.get('/', listRides);

// GET /api/rides/search - PostGIS route-matching search (pickup -> drop)
router.get('/search', searchRides);

// POST /api/rides - publish a new car or bike ride (requires Clerk auth)
router.post('/', createRide);

export default router;
