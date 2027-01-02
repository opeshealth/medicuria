package org.medicuria.hr;

import java.util.List;

/** The hospital's choices for the photo of a member of staff (registers/facility-settings.d/hr-staff-photo.json). The database reads them too (V1590). */
final class StaffPhotoSettings {
 private StaffPhotoSettings(){}
 static final String BY="staff_photo_changed_by",CONFIRM="staff_photo_needs_confirmation",MAX="staff_photo_max_bytes";
 static final List<SettingSpec> SPECS=List.of(
  SettingSpec.text(BY,"Who may add, replace or remove the photo of a member of staff","Qui peut ajouter, remplacer ou retirer la photo d’un membre du personnel","SELF,HR",2,7,"SELF|HR|SELF,HR|HR,SELF"),
  SettingSpec.number(CONFIRM,"Human Resources confirm a photo that the person added","Les Ressources humaines confirment une photo ajoutée par la personne",0,0,1),
  SettingSpec.number(MAX,"Largest photo file accepted, in bytes","Taille maximale du fichier d’une photo, en octets",5242880,102400,10485760));
}
