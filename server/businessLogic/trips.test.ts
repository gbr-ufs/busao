// SPDX-FileCopyrightText: 2026 Gabriel Santos de Souza <gabriel.santosdesouza@dcomp.ufs.br>
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { set_useful_sqlite_pragmas } from "../db/pragmas";
import { initializeDatabase, type Trip } from "../db/schema";
import {
	DatabaseSelectionError,
	DatabaseUpdateError,
	IDNotFoundError,
	TripTokenNotFoundError,
} from "../shared/errors";
import { dateYMDToString } from "../shared/utils";
import {
	addTrips,
	cancelTrip,
	cancelTripByID,
	clearTrips,
	updateSeatCount,
} from "./trips";

describe("Trips Management", () => {
	let DATABASE: Database;
	const TODAY = dateYMDToString(new Date());

	beforeEach(() => {
		DATABASE = new Database(":memory:", { strict: true });

		set_useful_sqlite_pragmas(DATABASE);
		initializeDatabase(DATABASE);

		DATABASE.query(
			"INSERT INTO configuration (id, one_way_seats, return_seats) VALUES (1, ?, ?);",
		).run(2, 2);
	});

	afterEach(() => {
		DATABASE.close();
	});

	test("[addTrips] Should throw an error due to 'configuration' being somehow 'undefined'", () => {
		DATABASE.query("DELETE FROM configuration WHERE id = 1;").run();

		expect(() =>
			addTrips(DATABASE, [
				{
					date: TODAY,
					name: "Ana",
					trip: "oneWay",
				},
			]),
		).toThrow(DatabaseSelectionError);
	});

	test("[addTrips] Should add 2 trips as 'confirmed' and 1 as 'waitlist'", () => {
		const [ana] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		expect(ana?.status).toBe("confirmed");

		const [bia] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Bia",
				trip: "oneWay",
			},
		]);

		expect(bia?.status).toBe("confirmed");

		const [carla] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Carla",
				trip: "oneWay",
			},
		]);

		expect(carla?.status).toBe("waitlist");
	});

	test("[addTrips] Should add a roundtrip", () => {
		const ana = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
			{
				date: TODAY,
				name: "Ana",
				trip: "return",
			},
		]);

		expect(ana[0]?.trip).toBe("oneWay");
		expect(ana[0]?.status).toBe("confirmed");
		expect(ana[1]?.trip).toBe("return");
		expect(ana[1]?.status).toBe("confirmed");
	});

	test("[cancelTrip] Should throw an error in case cancelling somehow returns 'undefined'", () => {
		const [ana] = addTrips(DATABASE, [
			{
				name: "Ana",
				trip: "oneWay",
				date: TODAY,
			},
		]);

		if (!ana) {
			throw new DatabaseUpdateError("trips");
		}

		DATABASE.run(
			"CREATE TRIGGER trips_ignore_cancel_update BEFORE UPDATE OF status ON trips WHEN NEW.status = 'cancelled' BEGIN SELECT RAISE(IGNORE); END;",
		);

		expect(() => cancelTrip(DATABASE, ana.tripToken)).toThrow(
			DatabaseUpdateError,
		);
	});

	test("[cancelTrip] Should throw an error due to an invalid trip token", () => {
		expect(() =>
			cancelTrip(DATABASE, "f6821db7-51f0-4515-b2d6-f7a24f89eea5"),
		).toThrow(TripTokenNotFoundError);
	});

	test("[cancelTrip] Should do nothing in case the trip is already cancelled", () => {
		const [ana] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		if (!ana) {
			throw new DatabaseUpdateError("trips");
		}

		const cancelledOnceAna = cancelTrip(DATABASE, ana.tripToken);
		const cancelledTwiceAna = cancelTrip(DATABASE, ana.tripToken);

		expect(cancelledOnceAna?.status).toBe("cancelled");
		expect(cancelledTwiceAna?.status).toBe("cancelled");
	});

	test("[cancelTrip] Should cancel and promote the oldest one on the waitlist", () => {
		const [ana] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		if (!ana) {
			throw new DatabaseUpdateError("trips");
		}

		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Bia",
				trip: "oneWay",
			},
		]);

		const [carla] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Carla",
				trip: "oneWay",
			},
		]);

		if (!carla) {
			throw new DatabaseUpdateError("trips");
		}

		const updatedAna = cancelTrip(DATABASE, ana.tripToken);

		const updatedCarla = DATABASE.query<Trip, [string]>(
			"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE id = ?;",
		).get(carla.id);

		expect(carla.status).toBe("waitlist");
		expect(updatedAna?.status).toBe("cancelled");
		expect(updatedCarla?.status).toBe("confirmed");
	});

	test("[clearTrips] Should cancel all one-way trips", () => {
		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);
		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Bia",
				trip: "oneWay",
			},
		]);
		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Carla",
				trip: "oneWay",
			},
		]);

		const [dani] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Daniele",
				trip: "return",
			},
		]);

		if (!dani) {
			throw new DatabaseUpdateError("trips");
		}

		const clearedTrips = clearTrips(DATABASE, TODAY, "oneWay");

		expect(clearedTrips).toHaveLength(3);

		for (const clearedTrip of clearedTrips) {
			expect(clearedTrip.status).toBe("cancelled");
		}

		const updatedDani = DATABASE.query<Trip, [string]>(
			"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE id = ?;",
		).get(dani.id);

		expect(updatedDani?.status).toBe("confirmed");
	});

	test("[cancelTripByID] Should throw an error in case cancelling somehow returns 'undefined'", () => {
		const [ana] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		if (!ana) {
			throw new DatabaseUpdateError("trips");
		}

		DATABASE.run(
			"CREATE TRIGGER trips_ignore_cancel_update BEFORE UPDATE OF status ON trips WHEN NEW.status = 'cancelled' BEGIN SELECT RAISE(IGNORE); END;",
		);

		expect(() => cancelTripByID(DATABASE, ana.id)).toThrow(DatabaseUpdateError);
	});

	test("[cancelTripByID] Should throw an error due to an invalid ID", () => {
		expect(() =>
			cancelTripByID(DATABASE, "f6821db7-51f0-4515-b2d6-f7a24f89eea5"),
		).toThrow(IDNotFoundError);
	});

	test("[cancelTripByID] Should do nothing in case the trip is already cancelled", () => {
		const [ana] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		if (!ana) {
			throw new DatabaseUpdateError("trips");
		}

		cancelTripByID(DATABASE, ana.id);

		const cancelledTwiceAna = cancelTripByID(DATABASE, ana.id);

		expect(cancelledTwiceAna.status).toBe("cancelled");
	});

	test("[cancelTripByID] Should cancel and promote the oldest one on the waitlist", () => {
		const [ana] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		if (!ana) {
			throw new DatabaseUpdateError("trips");
		}

		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Bia",
				trip: "oneWay",
			},
		]);

		const [carla] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Carla",
				trip: "oneWay",
			},
		]);

		if (!carla) {
			throw new DatabaseUpdateError("trips");
		}

		const updatedAna = cancelTripByID(DATABASE, ana.id);

		const updatedCarla = DATABASE.query<Trip, [string]>(
			"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE id = ?;",
		).get(carla.id);

		expect(updatedAna.status).toBe("cancelled");
		expect(updatedCarla?.status).toBe("confirmed");
	});

	test("[updateSeatCount] Should throw an error due to 'configuration' being somehow 'undefined'", () => {
		DATABASE.query("DELETE FROM configuration WHERE id = 1;").run();

		expect(() => updateSeatCount(DATABASE, "oneWay", 1, TODAY)).toThrow(
			DatabaseSelectionError,
		);
	});

	test("[updateSeatCount] Should increase the number of seats and promote trips from the waitlist", () => {
		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);
		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Bia",
				trip: "oneWay",
			},
		]);

		const [carla] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Carla",
				trip: "oneWay",
			},
		]);

		if (!carla) {
			throw new DatabaseUpdateError("trips");
		}

		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Daniele",
				trip: "oneWay",
			},
		]);

		const updatedConfiguration = updateSeatCount(DATABASE, "oneWay", 3, TODAY);

		const updatedCarla = DATABASE.query<Trip, [string]>(
			"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE id = ?;",
		).get(carla.id);

		expect(updatedConfiguration.oneWaySeats).toBe(3);
		expect(updatedCarla?.status).toBe("confirmed");
	});

	test("[updateSeatCount] Should decrease the number of seats and demote the most recent trip", () => {
		addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Ana",
				trip: "oneWay",
			},
		]);

		const [bia] = addTrips(DATABASE, [
			{
				date: TODAY,
				name: "Bia",
				trip: "oneWay",
			},
		]);

		if (!bia) {
			throw new DatabaseUpdateError("trips");
		}

		const updatedConfiguration = updateSeatCount(DATABASE, "oneWay", 1, TODAY);

		const updatedBia = DATABASE.query<Trip, [string]>(
			"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE id = ?;",
		).get(bia.id);

		expect(updatedConfiguration.oneWaySeats).toBe(1);
		expect(updatedBia?.status).toBe("waitlist");
	});
});
