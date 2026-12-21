import { InjectionToken } from '@angular/core';
import { PhotoSource } from '../models/photo.model';

export const PHOTO_SOURCE = new InjectionToken<PhotoSource>('PHOTO_SOURCE');
