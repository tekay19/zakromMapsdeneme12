/** @jest-environment jsdom */

import "@testing-library/jest-dom";
import React from "react";
import { describe, expect, it, jest, beforeEach } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("country-state-city", () => ({
  Country: {
    getAllCountries: () => [{ name: "Turkey", isoCode: "TR", flag: "TR" }],
  },
  State: {
    getStatesOfCountry: () => [],
  },
  City: {
    getCitiesOfCountry: () => [
      { name: "Istanbul", countryCode: "TR", stateCode: "" },
    ],
    getCitiesOfState: () => [],
  },
}));

import { SearchForm } from "@/components/SearchForm";

describe("SearchForm recent searches", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("replays a recent search from an accessible button", async () => {
    const onSearch = jest.fn();
    window.localStorage.setItem(
      "search_history",
      JSON.stringify([
        {
          id: "history-1",
          location: "Istanbul, TR",
          keyword: "cafe",
          timestamp: Date.now(),
          countryCode: "TR",
          cityName: "Istanbul",
        },
      ]),
    );

    render(
      <SearchForm onSearch={onSearch} isLoading={false} showRecentSearches />,
    );

    const replayButton = await screen.findByRole("button", {
      name: /istanbul, tr icin cafe aramasini tekrar ac/i,
    });
    fireEvent.click(replayButton);

    expect(onSearch).toHaveBeenCalledWith("Istanbul, Turkey", "cafe", {
      geoContext: {
        countryCode: "TR",
        stateCode: undefined,
        cityName: "Istanbul",
      },
    });
  });

  it("deletes a recent search without replaying it", async () => {
    const onSearch = jest.fn();
    window.localStorage.setItem(
      "search_history",
      JSON.stringify([
        {
          id: "history-2",
          location: "Istanbul, TR",
          keyword: "dentist",
          timestamp: Date.now(),
          countryCode: "TR",
          cityName: "Istanbul",
        },
      ]),
    );

    render(
      <SearchForm onSearch={onSearch} isLoading={false} showRecentSearches />,
    );

    const deleteButton = await screen.findByRole("button", {
      name: /istanbul, tr ve dentist aramasini sil/i,
    });
    fireEvent.click(deleteButton);

    expect(onSearch).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(
        screen.queryByRole("button", {
          name: /istanbul, tr icin dentist aramasini tekrar ac/i,
        }),
      ).not.toBeInTheDocument();
    });
    expect(window.localStorage.getItem("search_history")).toBe("[]");
  });
});
