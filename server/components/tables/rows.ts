// SPDX-FileCopyrightText: 2026 Gabriel Santos de Souza <gabriel.santosdesouza@dcomp.ufs.br>
//
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Database } from "bun:sqlite";
import type { Trip } from "../../db/schema";
import type { i18n, TripDirection, TripStatus } from "../../shared/types";
import { dateYMDToString } from "../../shared/utils";
import { renderAdminCancelTripForm } from "../forms";

/**
 * Renders the rows of the admin trip table.
 *
 * @remarks
 *
 * Each row consists of the name associated to the trip, and
 * {@link renderAdminCancelTripForm | a form to cancel the associated trip by ID}.
 *
 * @param i18n - The internationalisation object.
 * @param database - The project's database.
 * @param date - The current date.
 * @param trip - The direction of the trips.
 * @param status - The status of the trips.
 * @param search - The current search query of the {@link "components/tables".renderAdminTripsTable | associated table}.
 * @returns The rows of an admin table.
 */
export function renderAdminTripsRows(
	i18n: i18n,
	database: Database,
	date: Date,
	trip: TripDirection,
	status: TripStatus,
	search: string,
): string {
	const formattedDate = dateYMDToString(date);
	const currentTrips = search
		? database
				.query<Trip, [string, TripStatus, TripDirection, string]>(
					"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE date = ? AND status = ? AND trip = ? AND name LIKE ?;",
				)
				.all(formattedDate, status, trip, `%${search}%`)
		: database
				.query<Trip, [string, TripStatus, TripDirection]>(
					"SELECT id, date, name, trip, trip_token AS tripToken, status FROM trips WHERE date = ? AND status = ? AND trip = ?;",
				)
				.all(formattedDate, status, trip);
	const rows = currentTrips
		.map(
			(trip) => `<tr>
  <td>${trip.name}</td>
  <td>
    ${renderAdminCancelTripForm(i18n, trip.id)}
  </td>
</tr>`,
		)
		.join("");

	return rows;
}
