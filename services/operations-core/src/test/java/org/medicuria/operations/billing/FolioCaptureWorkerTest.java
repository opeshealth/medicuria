package org.medicuria.operations.billing;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The pace of the second collector (operations, blood, trips, rounds, doses, bed days) follows the hospital's two capture settings. */
final class FolioCaptureWorkerTest {
 @Test void theShippedSettingsKeepThirtySeconds(){
  assertEquals(30,FolioCaptureWorker.pause(-1,false,10,20));
  assertEquals(30,FolioCaptureWorker.pause(30,false,10,20));
 }
 @Test void aLongerIntervalAndAQuietHourAreFollowed(){
  assertEquals(120,FolioCaptureWorker.pause(30,true,120,20));
  assertEquals(60,FolioCaptureWorker.pause(30,false,10,300));
  assertEquals(300,FolioCaptureWorker.pause(240,false,10,300));
  assertEquals(30,FolioCaptureWorker.pause(300,true,10,300));
 }
}
