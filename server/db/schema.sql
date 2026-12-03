-- SPDX-FileCopyrightText: 2026 Gabriel Santos de Souza <gabriel.santosdesouza@dcomp.ufs.br>
--
-- SPDX-License-Identifier: GPL-3.0-or-later

CREATE TABLE IF NOT EXISTS configuration (
	id INTEGER PRIMARY KEY NOT NULL,
	one_way_seats INTEGER NOT NULL,
	return_seats INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS trips (
	id TEXT PRIMARY KEY NOT NULL,
	date TEXT NOT NULL,
	name TEXT NOT NULL,
	trip TEXT NOT NULL CHECK (trip IN ('oneWay', 'return')),
	trip_token TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'waitlist' CHECK (status IN ('cancelled', 'confirmed', 'waitlist'))
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
	id TEXT PRIMARY KEY NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_trips_trip_token ON trips (trip_token);
CREATE INDEX IF NOT EXISTS idx_trips_date_trip_status ON trips (date, trip, status);
