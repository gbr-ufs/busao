// SPDX-FileCopyrightText: 2026 Gabriel Santos de Souza <gabriel.santosdesouza@dcomp.ufs.br>
//
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import type { TripDirection, TripStatus } from "../shared/types";

export type Configuration = {
	id: number;
	oneWaySeats: number;
	returnSeats: number;
};

export type Trip = {
	id: string;
	date: string;
	name: string;
	trip: TripDirection;
	tripToken: string;
	status: TripStatus;
};

export type Session = {
	id: string;
};

const SCHEMA_SQL = readFileSync(
	new URL("./schema.sql", import.meta.url),
	"utf8",
);

/**
 * Creates the database tables and indexes if they do not already exist.
 *
 * @param database - The project's database.
 */
export function initializeDatabase(database: Database): void {
	database.run(SCHEMA_SQL);
}
