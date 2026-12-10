import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export const fetchActivities = createAsyncThunk('activities/fetchActivities', async () => {
  const response = await axios.get(`${API_URL}/api/activities`);
  return response.data;
});

export const createActivity = createAsyncThunk(
  'activities/createActivity',
  async (activityData, { rejectWithValue }) => {
    try {
      const response = await axios.post(`${API_URL}/api/activities`, activityData);
      return response.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || err.message || 'Failed to create activity');
    }
  }
);

export const updateActivity = createAsyncThunk(
  'activities/updateActivity',
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await axios.put(`${API_URL}/api/activities/${id}`, data);
      return response.data;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || err.message || 'Failed to update activity');
    }
  }
);

export const deleteActivity = createAsyncThunk(
  'activities/deleteActivity',
  async (id, { rejectWithValue }) => {
    try {
      await axios.delete(`${API_URL}/api/activities/${id}`);
      return id;
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || err.message || 'Failed to delete activity');
    }
  }
);

const activitiesSlice = createSlice({
  name: 'activities',
  initialState: {
    items: [],
    loading: false,
    error: null,
    status: 'idle'
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchActivities.pending, (state) => {
        state.loading = true;
        state.status = 'loading';
      })
      .addCase(fetchActivities.fulfilled, (state, action) => {
        state.loading = false;
        state.items = Array.isArray(action.payload) ? action.payload : [];
        state.status = 'succeeded';
      })
      .addCase(fetchActivities.rejected, (state, action) => {
        state.loading = false;
        state.error = action.error.message;
        state.status = 'failed';
      })
      .addCase(createActivity.fulfilled, (state, action) => {
        const created = action.payload;
        if (!created?._id) return;
        const idx = state.items.findIndex((a) => a._id === created._id);
        if (idx !== -1) {
          state.items[idx] = {
            ...state.items[idx],
            ...created,
            usageCount: created.usageCount !== undefined ? created.usageCount : state.items[idx].usageCount
          };
        } else {
          state.items.unshift(created);
        }
      })
      .addCase(updateActivity.fulfilled, (state, action) => {
        const updated = action.payload;
        if (!updated?._id) return;
        const idx = state.items.findIndex((a) => a._id === updated._id);
        if (idx !== -1) {
          state.items[idx] = {
            ...state.items[idx],
            ...updated,
            usageCount: updated.usageCount !== undefined ? updated.usageCount : state.items[idx].usageCount
          };
        }
      })
      .addCase(deleteActivity.fulfilled, (state, action) => {
        state.items = state.items.filter((a) => a._id !== action.payload);
      });
  }
});

export default activitiesSlice.reducer;
