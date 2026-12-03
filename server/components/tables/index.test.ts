// SPDX-FileCopyrightText: 2026 Gabriel Santos de Souza <gabriel.santosdesouza@dcomp.ufs.br>
//
// SPDX-License-Identifier: GPL-3.0-or-later

import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { randomUUIDv7 } from "bun";
import { set_useful_sqlite_pragmas } from "../../db/pragmas";
import { initializeDatabase, type Trip } from "../../db/schema";
import { enUS } from "../../i18n/enUS";
import { dateYMDToString } from "../../shared/utils";
import { renderAdminTripsTable } from ".";

describe("Table Components", () => {
	let DATABASE: Database;

	beforeEach(() => {
		DATABASE = new Database(":memory:", { strict: true });

		set_useful_sqlite_pragmas(DATABASE);
		initializeDatabase(DATABASE);

		DATABASE.query(
			"INSERT INTO configuration (id, one_way_seats, return_seats) VALUES (1, ?, ?);",
		).run(1, 1);
	});

	afterEach(() => {
		DATABASE.close();
	});

	test("[renderAdminTripsTable] Should render the table containing all trips for administration purposes", async () => {
		const date = new Date();
		const ana = DATABASE.query<Trip, [string, string, string, string, string]>(
			"INSERT INTO trips (id, date, name, trip, trip_token) VALUES (?, ?, ?, ?, ?) RETURNING id, date, name, trip, trip_token AS tripToken, status;",
		).get(
			randomUUIDv7(),
			dateYMDToString(date),
			"Ana",
			"oneWay",
			randomUUIDv7(),
		)!;
		const search = "Ana";
		const table = renderAdminTripsTable(
			enUS,
			DATABASE,
			"/trips",
			new Date(),
			"oneWay",
			"confirmed",
			search,
		);

		expect(table).toContain(ana.name);
	});
});
