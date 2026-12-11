package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class CasualtyBoardCheckTest {
 private static final UUID C=UUID.randomUUID();
 @Test void registrationRules(){
  assertDoesNotThrow(()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("IMMEDIATE","MALE",30,"Blue shirt, leg wound",C)));
  assertDoesNotThrow(()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("MINIMAL","UNKNOWN",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("RED","MALE",30,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","X",30,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","MALE",130,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","MALE",3,"<script>",C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkRegister(new CasualtyBoard.Register("DELAYED","MALE",3,null,null)));
 }
 @Test void commandRules(){
  assertDoesNotThrow(()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("TRIAGE",1L,"DELAYED",null,null,null,null,C)));
  assertDoesNotThrow(()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("IDENTIFY",2L,null,UUID.randomUUID(),null,null,null,C)));
  assertDoesNotThrow(()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DISPOSITION",2L,null,null,"THEATRE","Theatre 1",null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("TRIAGE",0L,"DELAYED",null,null,null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("IDENTIFY",1L,null,null,null,null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DISPOSITION",1L,null,null,"HOME",null,null,C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DESCRIBE",1L,null,null,null,null,"  ",C)));
  assertThrows(IllegalArgumentException.class,()->CasualtyBoard.checkCommand(new CasualtyBoard.Command("DELETE",1L,null,null,null,null,null,C)));
 }
}
