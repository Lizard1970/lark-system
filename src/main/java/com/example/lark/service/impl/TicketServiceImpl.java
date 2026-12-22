package com.example.lark.service.impl;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.baomidou.mybatisplus.extension.service.impl.ServiceImpl;
import com.example.lark.common.BizException;
import com.example.lark.entity.Ticket;
import com.example.lark.entity.TicketFlow;
import com.example.lark.entity.User;
import com.example.lark.mapper.TicketFlowMapper;
import com.example.lark.mapper.TicketMapper;
import com.example.lark.service.TicketService;
import com.example.lark.service.UserService;
import com.example.lark.vo.TicketDetailVO;
import jakarta.annotation.Resource;
import org.springframework.beans.BeanUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

@Service
public class TicketServiceImpl extends ServiceImpl<TicketMapper, Ticket>
        implements TicketService {

    @Resource
    private TicketFlowMapper ticketFlowMapper;

    @Resource
    private UserService userService;

    // ==================== 查询 ====================

    @Override
    public IPage<Ticket> poolPage(Integer pageNum, Integer pageSize, String keyword, String type) {
        Page<Ticket> page = new Page<>(pageNum, pageSize);

        LambdaQueryWrapper<Ticket> wrapper = new LambdaQueryWrapper<>();
        // 工单池 = 状态待处理 且 还没人接单
        wrapper.eq(Ticket::getStatus, "PENDING")
               .isNull(Ticket::getHandlerId);

        applyKeywordAndType(wrapper, keyword, type);
        wrapper.orderByDesc(Ticket::getCreateTime);

        return this.page(page, wrapper);
    }

    @Override
    public IPage<Ticket> myPage(Long userId, String group,
                                Integer pageNum, Integer pageSize,
                                String keyword, String type) {
        Page<Ticket> page = new Page<>(pageNum, pageSize);

        LambdaQueryWrapper<Ticket> wrapper = new LambdaQueryWrapper<>();
        wrapper.eq(Ticket::getHandlerId, userId);

        // group=done 查已关闭，其余（active）查处理中
        if ("done".equals(group)) {
            wrapper.eq(Ticket::getStatus, "CLOSED");
        } else {
            wrapper.eq(Ticket::getStatus, "PROCESSING");
        }

        applyKeywordAndType(wrapper, keyword, type);
        wrapper.orderByDesc(Ticket::getUpdateTime);

        return this.page(page, wrapper);
    }

    @Override
    public TicketDetailVO detail(Long id) {
        Ticket ticket = mustGet(id);

        List<TicketFlow> flows = ticketFlowMapper.selectList(
                new LambdaQueryWrapper<TicketFlow>()
                        .eq(TicketFlow::getTicketId, id)
                        .orderByAsc(TicketFlow::getCreateTime)
                        .orderByAsc(TicketFlow::getId)
        );

        TicketDetailVO vo = new TicketDetailVO();
        BeanUtils.copyProperties(ticket, vo);
        vo.setFlows(flows);
        return vo;
    }

    // ==================== 接单 ====================

    /**
     * 抢单：用「带条件的 UPDATE」保证并发安全。
     * 只有当工单仍是 PENDING 且 handler_id 为空时，更新才会影响 1 行。
     * 两个用户同时点接单，数据库行锁也只会让其中一个成功，另一个影响行数为 0。
     * 千万不要先 select 判断再 update，那样两人可能都读到 NULL 而重复接单。
     */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void claim(Long id, Long userId, String username) {
        LambdaUpdateWrapper<Ticket> wrapper = new LambdaUpdateWrapper<Ticket>()
                .eq(Ticket::getId, id)
                .eq(Ticket::getStatus, "PENDING")
                .isNull(Ticket::getHandlerId)
                .set(Ticket::getHandlerId, userId)
                .set(Ticket::getHandlerName, username)
                .set(Ticket::getStatus, "PROCESSING")
                // update(wrapper) 没有实体对象，自动填充 updateTime 不保证触发，这里显式设置
                .set(Ticket::getUpdateTime, LocalDateTime.now());

        boolean updated = this.update(wrapper);
        if (!updated) {
            throw new BizException("手慢了，工单已被其他人接单或状态已变化");
        }

        recordFlow(id, "CLAIM", userId, username, username + " 接单");
    }

    // ==================== 转派 ====================

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void transfer(Long id, Long operatorId, String operatorName,
                         Long targetHandlerId, String remark) {
        Ticket ticket = mustGet(id);

        if ("CLOSED".equals(ticket.getStatus())) {
            throw new BizException("工单已关闭，不能转派");
        }
        // 只能转派自己名下的工单，防止直接调接口操作别人的工单
        if (!operatorId.equals(ticket.getHandlerId())) {
            throw new BizException("只能转派自己处理中的工单");
        }
        if (operatorId.equals(targetHandlerId)) {
            throw new BizException("不能转派给自己");
        }

        User target = userService.getById(targetHandlerId);
        if (target == null) {
            throw new BizException("目标处理人不存在");
        }

        ticket.setHandlerId(target.getId());
        ticket.setHandlerName(target.getUsername());
        ticket.setUpdateTime(LocalDateTime.now());
        this.updateById(ticket);

        String text = "转派给 " + target.getUsername()
                + (remark != null && !remark.isBlank() ? "：" + remark.trim() : "");
        recordFlow(id, "TRANSFER", operatorId, operatorName, text);
    }

    // ==================== 关闭 ====================

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void close(Long id, Long operatorId, String operatorName, String remark) {
        Ticket ticket = mustGet(id);

        if (!operatorId.equals(ticket.getHandlerId())) {
            throw new BizException("只能关闭自己处理中的工单");
        }
        // 状态校验放在后端，不能信前端传来的状态
        if (!"PROCESSING".equals(ticket.getStatus())) {
            throw new BizException("只有处理中的工单才能关闭");
        }
        if (remark == null || remark.isBlank()) {
            throw new BizException("请填写处理结果 / 关闭说明");
        }

        ticket.setStatus("CLOSED");
        ticket.setCloseRemark(remark.trim());
        ticket.setUpdateTime(LocalDateTime.now());
        this.updateById(ticket);

        recordFlow(id, "CLOSE", operatorId, operatorName, remark.trim());
    }

    // ==================== 私有复用方法 ====================

    /** 关键词（标题 / 工单号）+ 类型筛选，pool 和 mine 共用 */
    private void applyKeywordAndType(LambdaQueryWrapper<Ticket> wrapper,
                                     String keyword, String type) {
        if (keyword != null && !keyword.isBlank()) {
            String kw = keyword.trim();
            wrapper.and(q -> q.like(Ticket::getTitle, kw)
                              .or().like(Ticket::getTicketNo, kw));
        }
        if (type != null && !type.isBlank()) {
            wrapper.eq(Ticket::getType, type);
        }
    }

    private Ticket mustGet(Long id) {
        Ticket ticket = this.getById(id);
        if (ticket == null) {
            throw new BizException("工单不存在");
        }
        return ticket;
    }

    /** 写一条流转记录；和工单更新在同一事务，要么都成功要么都回滚 */
    private void recordFlow(Long ticketId, String action,
                            Long operatorId, String operatorName, String remark) {
        TicketFlow flow = new TicketFlow();
        flow.setTicketId(ticketId);
        flow.setAction(action);
        flow.setOperatorId(operatorId);
        flow.setOperatorName(operatorName);
        flow.setRemark(remark);
        ticketFlowMapper.insert(flow);
    }
}
