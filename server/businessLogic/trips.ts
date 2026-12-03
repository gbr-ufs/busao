// SPDX-FileCopyrightText: 2026 Gabriel Santos de Souza <gabriel.santosdesouza@dcomp.ufs.br>
//
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Database } from "bun:sqlite";
import { randomUUIDv7 } from "bun";
import type { Configuration, Trip } from "../db/schema";
import {
	DatabaseSelectionError,
	DatabaseUpdateError,
	IDNotFoundError,
	TripTokenNotFoundError,
} from "../shared/errors";
import type {
	PassengerInput,
	TripDirection,
	TripStatus,
} from "../shared/types";

/**
 * Schedule trips based on provided information.
 *
 * @remarks
 *
 * `passengerInputs` is a list to support roundtrips.
 *
 * If the seat count for the direction of the trip is at capacity, the trip
 * is added to the waitlist and put on hold.
 *
 * @param database - The project's database.
 * @param passengerInputs - Passenger information necessary to register a trip.
 * @returns The trips as added to the database.
 * @throws {@link "shared/errors".DatabaseSelectionError | DatabaseSelectionError}
 * Thrown in case the "configuration" table has no rows.
 */
export function addTrips(
	database: Database,
	passengerInputs: PassengerInput[],
): Trip[] {
	const selectConfiguration = database.query<Configuration, []>(
		"SELECT id, one_way_seats AS oneWaySeats, return_seats AS returnSeats FROM configuration WHERE id = 1;",
	);
	const countConfirmed = database.query<
		{ count: number },
		[string, TripDirection]
	>(
		"SELECT COUNT(*) AS count FROM trips WHERE date = ? AND status = 'confirmed' AND trip = ?;",
	);
	const insertTrip = database.query<
		Trip,
		[string, string, string, TripDirection, string, TripStatus]
	>(
		"INSERT INTO trips (id, date, name, trip, trip_token, status) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, date, name, trip, trip_token AS tripToken, status;",
	);

	const transaction = database.transaction(() => {
		const resultList: Trip[] = [];
		const currentConfiguration = selectConfiguration.get();

		// Would happen in case the "configuration" table has no rows.
		if (!currentConfiguration) {
			throw new DatabaseSelectionError("configuration");
		}

		for (const input of passengerInputs) {
			const maxSeats =
				input.trip === "oneWay"
					? currentConfiguration.oneWaySeats
					: currentConfiguration.returnSeats;
			// Impossible to be null due to the call to COUNT(*).
			const confirmed = countConfirmed.get(input.date, input.trip)!;
			const status: TripStatus =
				confirmed.count >= maxSeats ? "waitlist" : "confirmed";

			const inserted = insertTrip.get(
				randomUUIDv7(),
				input.date,
				input.name,
				input.trip,
				randomUUIDv7(),
				status,
			);

			// Impossible to be null because SQLite would
			// throw on an insertion failure.
			resultList.push(inserted!);
		}

		return resultList;
	});

	return transaction.immediate();
}

/**
 * Cancels a trip via token.
 *
 * @remarks
 *
 * As a side-effect, if the trip was confirmed, it increases the priority
 * of the oldest entry in the waitlist.
 *
 * @param database - The project's database.
 * @param token - The token of the trip.
 * @returns The trip as updated in the database.
 * @throws {@link "shared/errors".TripTokenNotFoundError | TripTokenNotFoundError}
 * Thrown in case the token wasn't found in the database.
 * @throws {@link "shared/errors".DatabaseUpdateError | DatabaseUpdateError}
 * Thrown in case something went wrong while cancelling the trip.
 */
export function cancelTrip(database: Database, token: string): Trip {
	const selectTripByToken = database.query<Trip, [string]>(
		"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE trip_token = ?;",
	);
	const cancelTripByIdQuery = database.query<Trip, [string]>(
		"UPDATE trips SET status = 'cancelled' WHERE id = ? RETURNING id, date, name, trip, trip_token AS tripToken, status;",
	);
	const selectOldestWaitlist = database.query<Trip, [string, TripDirection]>(
		"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE date = ? AND status = 'waitlist' AND trip = ? ORDER BY id, name LIMIT 1;",
	);
	const confirmTripById = database.query<null, [string]>(
		"UPDATE trips SET status = 'confirmed' WHERE id = ?;",
	);

	const transaction = database.transaction(() => {
		const trip = selectTripByToken.get(token);

		if (!trip) {
			throw new TripTokenNotFoundError(token);
		}

		if (trip.status === "cancelled") {
			return trip;
		}

		const cancelledTrip = cancelTripByIdQuery.get(trip.id);

		if (!cancelledTrip) {
			throw new DatabaseUpdateError("trips");
		}

		if (trip.status === "confirmed") {
			const oldestOnWaitlist = selectOldestWaitlist.get(trip.date, trip.trip);

			if (oldestOnWaitlist) {
				confirmTripById.run(oldestOnWaitlist.id);
			}
		}

		return cancelledTrip;
	});

	return transaction.immediate();
}

/**
 * Cancels all trips of a certain direction.
 *
 * @param database - The project's database.
 * @param date - The date of the trips in YYYY-MM-DD format..
 * @param trip - The direction of the trips.
 * @returns The trips as updated in the database.
 */
export function clearTrips(
	database: Database,
	date: string,
	trip: TripDirection,
): Trip[] {
	return database
		.query<Trip, [string, TripDirection]>(
			"UPDATE trips SET status = 'cancelled' WHERE date = ? AND trip = ? RETURNING id, date, name, trip, trip_token AS tripToken, status;",
		)
		.all(date, trip);
}

/**
 * Cancels a trip via ID.
 *
 *
 * @remarks
 *
 * As a side-effect, if the trip was confirmed, it increases the priority
 * of the oldest entry in the waitlist.
 *
 * @param database - The project's database.
 * @param id - The ID of the trip.
 * @returns The trip as updated in the database.
 */
export function cancelTripByID(database: Database, id: string): Trip {
	const selectTripById = database.query<Trip, [string]>(
		"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE id = ?;",
	);
	const cancelTripByIdQuery = database.query<Trip, [string]>(
		"UPDATE trips SET status = 'cancelled' WHERE id = ? RETURNING id, date, name, trip, trip_token AS tripToken, status;",
	);
	const selectOldestWaitlist = database.query<Trip, [string, TripDirection]>(
		"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE date = ? AND status = 'waitlist' AND trip = ? ORDER BY id, name LIMIT 1;",
	);
	const confirmTripById = database.query<null, [string]>(
		"UPDATE trips SET status = 'confirmed' WHERE id = ?;",
	);

	const transaction = database.transaction(() => {
		const trip = selectTripById.get(id);

		if (!trip) {
			throw new IDNotFoundError(id);
		}

		if (trip.status === "cancelled") {
			return trip;
		}

		const result = cancelTripByIdQuery.get(trip.id);

		if (!result) {
			throw new DatabaseUpdateError("trips");
		}

		if (trip.status === "confirmed") {
			const oldestOnWaitlist = selectOldestWaitlist.get(trip.date, trip.trip);

			if (oldestOnWaitlist) {
				confirmTripById.run(oldestOnWaitlist.id);
			}
		}

		return result;
	});

	return transaction.immediate();
}

/**
 * Updates the seat count of a trip tale.
 *
 * @remarks
 *
 * If the number goes up, waitlist candidates are promoted
 * from oldest to newest.
 *
 * If the number goes down, confirmed candidates are demoted
 * from newest to oldest.
 *
 * Name is the tie-breaker criteria.
 *
 * @param database - The project's database.
 * @param trip - The direction associated with the table that will be updated.
 * @param newTotalSeats - How many seats will the table have now.
 * @param date - The date of the trips in YYYY-MM-DD format..
 * @returns The configuration as updated in the database.
 * @throws {@link "shared/errors".DatabaseSelectionError | DatabaseSelectionError}
 * Thrown in case the "configuration" table has no rows.
 */
export function updateSeatCount(
	database: Database,
	trip: TripDirection,
	newTotalSeats: number,
	date: string,
): Configuration {
	const selectConfiguration = database.query<Configuration, []>(
		"SELECT id, one_way_seats AS oneWaySeats, return_seats AS returnSeats FROM configuration WHERE id = 1;",
	);
	const promoteWaitlist = database.query<null, [string, TripDirection, number]>(
		"UPDATE trips SET status = 'confirmed' WHERE id IN (SELECT id FROM trips WHERE date = ? AND status = 'waitlist' AND trip = ? ORDER BY id ASC, name ASC LIMIT ?);",
	);
	const demoteConfirmed = database.query<null, [string, TripDirection, number]>(
		"UPDATE trips SET status = 'waitlist' WHERE id IN (SELECT id FROM trips WHERE date = ? AND status = 'confirmed' AND trip = ? ORDER BY id DESC, name DESC LIMIT ?);",
	);
	const updateConfiguration = database.query<Configuration, [number]>(
		trip === "oneWay"
			? "UPDATE configuration SET one_way_seats = ? WHERE id = 1 RETURNING id, one_way_seats AS oneWaySeats, return_seats AS returnSeats;"
			: "UPDATE configuration SET return_seats = ? WHERE id = 1 RETURNING id, one_way_seats AS oneWaySeats, return_seats AS returnSeats;",
	);

	const transaction = database.transaction(() => {
		const currentConfiguration = selectConfiguration.get();

		// Would happen in case the "configuration" table has no rows.
		if (!currentConfiguration) {
			throw new DatabaseSelectionError("configuration");
		}

		const totalSeats =
			trip === "oneWay"
				? currentConfiguration.oneWaySeats
				: currentConfiguration.returnSeats;

		const diff = newTotalSeats - totalSeats;

		if (newTotalSeats > totalSeats) {
			promoteWaitlist.run(date, trip, diff);
		}

		if (newTotalSeats < totalSeats) {
			demoteConfirmed.run(date, trip, Math.abs(diff));
		}

		const updatedConfiguration = updateConfiguration.get(newTotalSeats);

		return updatedConfiguration!;
	});

	return transaction.immediate();
}
